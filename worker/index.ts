const SESSION_COOKIE = "viagem_session";
const SESSION_TTL_DAYS = 30;

interface PassengerRow {
  id: number;
  name: string;
  normalized_name: string;
  phone: string;
  role: "passenger" | "admin";
  created_at: string;
}

interface SeatRow {
  seat_number: number;
  passenger_id: number | null;
  reserved_at: string | null;
  reserved_by: string | null;
  blocked: number;
  block_reason: string | null;
  passenger_name: string | null;
  passenger_phone: string | null;
  passenger_role: "passenger" | "admin" | null;
}

function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePhone(input: string): string {
  let digits = input.replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    digits = digits.slice(2);
  }
  return digits;
}

function shortDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.trim();
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function firstNameOnly(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts[0] ?? fullName.trim();
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function buildSessionCookie(token: string, request: Request, maxAgeSeconds: number): string {
  const url = new URL(request.url);
  const isSecure = url.protocol === "https:";
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

function jsonResponse(data: unknown, status = 200, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json; charset=utf-8");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: h });
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function getAuthenticatedUser(request: Request, db: D1Database): Promise<PassengerRow | null> {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT p.id, p.name, p.normalized_name, p.phone, p.role, p.created_at
       FROM sessions s
       JOIN passengers p ON p.id = s.passenger_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
    )
    .bind(tokenHash)
    .first<PassengerRow>();

  return row ?? null;
}

async function isSelectionOpen(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare("SELECT value FROM settings WHERE key = 'selection_open'")
    .first<{ value: string }>();
  return row ? row.value === "true" : true;
}

async function getUserSeatNumber(db: D1Database, passengerId: number): Promise<number | null> {
  const row = await db
    .prepare("SELECT seat_number FROM seats WHERE passenger_id = ?")
    .bind(passengerId)
    .first<{ seat_number: number }>();
  return row?.seat_number ?? null;
}

function parseBulkLine(rawLine: string): { name: string; phone: string; role: "passenger" | "admin" } | null {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  // Detect optional role tag at the end (e.g. ", admin" or "- adm")
  let role: "passenger" | "admin" = "passenger";
  let cleaned = trimmed;
  const roleMatch = cleaned.match(/[,;\-|\t]\s*(adm|admin|administrador)\s*$/i);
  if (roleMatch) {
    role = "admin";
    cleaned = cleaned.slice(0, roleMatch.index).trim();
  }

  // Try structured delimiters first: tab, semicolon, pipe, comma, dash
  let namePart = "";
  let phonePart = "";

  const sepMatch = cleaned.match(/^(.+?)\s*[\t;|,]\s*([+\d()\s.-]{8,})$/);
  if (sepMatch) {
    namePart = sepMatch[1].trim();
    phonePart = sepMatch[2].trim();
  } else {
    const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+([+\d()\s.-]{8,})$/);
    if (dashMatch) {
      namePart = dashMatch[1].trim();
      phonePart = dashMatch[2].trim();
    } else {
      // Fallback: find trailing phone number pattern
      const tailPhone = cleaned.match(/^(.+?)\s+([+]?\(?\d{2}\)?[\s.-]?\d{4,5}[\s.-]?\d{4})$/);
      if (tailPhone) {
        namePart = tailPhone[1].trim();
        phonePart = tailPhone[2].trim();
      } else {
        return null;
      }
    }
  }

  // Strip leading numbering like "1. " or "01) "
  namePart = namePart.replace(/^\d+\s*[.)\-–]\s*/, "").trim();
  const phone = normalizePhone(phonePart);
  if (namePart.length < 2 || phone.length < 8) return null;

  return { name: namePart, phone, role };
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const db = env.DB;

  if (path === "/api/health" && method === "GET") {
    return jsonResponse({ ok: true });
  }

  // POST /api/auth/login
  if (path === "/api/auth/login" && method === "POST") {
    const body = await readJsonBody<{ name?: string; phone?: string }>(request);
    if (!body?.name || !body?.phone) {
      return jsonResponse({ error: "Informe seu nome e número de telefone." }, 400);
    }

    const inputNormName = normalizeName(body.name);
    const inputPhone = normalizePhone(body.phone);

    if (inputNormName.length < 2 || inputPhone.length < 8) {
      return jsonResponse(
        { error: "Verifique se digitou seu nome e o telefone com DDD corretamente." },
        400
      );
    }

    const candidates = await db
      .prepare(
        "SELECT id, name, normalized_name, phone, role, created_at FROM passengers WHERE phone = ?"
      )
      .bind(inputPhone)
      .all<PassengerRow>();

    const rows = candidates.results ?? [];
    if (rows.length === 0) {
      console.log(JSON.stringify({ event: "login_failed", reason: "phone_not_found" }));
      return jsonResponse(
        {
          error:
            "Nome ou telefone não encontrado na lista da viagem. Confira o DDD ou fale com a coordenação.",
        },
        401
      );
    }

    // 1. Exact normalized name match
    let matched = rows.find((r) => r.normalized_name === inputNormName);

    // 2. Prefix / first-name match if unique among passengers sharing that phone
    if (!matched) {
      const prefixMatches = rows.filter(
        (r) =>
          r.normalized_name.startsWith(inputNormName + " ") ||
          inputNormName.startsWith(r.normalized_name + " ")
      );
      if (prefixMatches.length === 1) {
        matched = prefixMatches[0];
      } else if (prefixMatches.length > 1) {
        return jsonResponse(
          { error: "Há mais de uma pessoa cadastrada com este telefone. Digite seu nome completo." },
          401
        );
      }
    }

    if (!matched) {
      console.log(JSON.stringify({ event: "login_failed", reason: "name_mismatch" }));
      return jsonResponse(
        { error: "O nome não confere com o telefone informado. Verifique e tente novamente." },
        401
      );
    }

    const token = generateSessionToken();
    const tokenHash = await sha256Hex(token);
    const maxAgeSeconds = SESSION_TTL_DAYS * 24 * 60 * 60;

    await db
      .prepare(
        `INSERT INTO sessions (token_hash, passenger_id, expires_at)
         VALUES (?, ?, datetime('now', '+' || ? || ' days'))`
      )
      .bind(tokenHash, matched.id, SESSION_TTL_DAYS)
      .run();

    const seatNumber = await getUserSeatNumber(db, matched.id);

    console.log(
      JSON.stringify({ event: "login_success", passengerId: matched.id, role: matched.role })
    );

    return jsonResponse(
      {
        user: {
          id: matched.id,
          name: matched.name,
          role: matched.role,
          seatNumber,
        },
      },
      200,
      {
        "Set-Cookie": buildSessionCookie(token, request, maxAgeSeconds),
      }
    );
  }

  // POST /api/auth/logout
  if (path === "/api/auth/logout" && method === "POST") {
    const cookies = parseCookies(request.headers.get("Cookie"));
    const token = cookies[SESSION_COOKIE];
    if (token) {
      const tokenHash = await sha256Hex(token);
      await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    }
    return jsonResponse({ ok: true }, 200, {
      "Set-Cookie": buildSessionCookie("", request, 0),
    });
  }

  // Authenticated routes below
  const user = await getAuthenticatedUser(request, db);
  if (!user) {
    return jsonResponse({ error: "Sessão expirada. Faça login novamente." }, 401);
  }

  // GET /api/auth/me
  if (path === "/api/auth/me" && method === "GET") {
    const seatNumber = await getUserSeatNumber(db, user.id);
    return jsonResponse({
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        seatNumber,
      },
    });
  }

  // GET /api/seats
  if (path === "/api/seats" && method === "GET") {
    const [seatsResult, open] = await Promise.all([
      db
        .prepare(
          `SELECT s.seat_number, s.passenger_id, s.reserved_at, s.reserved_by, s.blocked, s.block_reason,
                  p.name AS passenger_name, p.phone AS passenger_phone, p.role AS passenger_role
           FROM seats s
           LEFT JOIN passengers p ON p.id = s.passenger_id
           ORDER BY s.seat_number ASC`
        )
        .all<SeatRow>(),
      isSelectionOpen(db),
    ]);

    const seats = (seatsResult.results ?? []).map((row) => {
      const isMine = row.passenger_id === user.id;
      const status = row.blocked
        ? "blocked"
        : isMine
          ? "mine"
          : row.passenger_id !== null
            ? "occupied"
            : "available";

      return {
        seatNumber: row.seat_number,
        status,
        occupantFirstName: row.passenger_name ? firstNameOnly(row.passenger_name) : null,
        occupantShortName: row.passenger_name ? shortDisplayName(row.passenger_name) : null,
        occupantName: row.passenger_name ?? null,
        occupantPhone: user.role === "admin" ? row.passenger_phone : null,
        occupantId: user.role === "admin" ? row.passenger_id : null,
        reservedAt: row.reserved_at,
        blockReason: row.block_reason,
      };
    });

    const mySeat = seats.find((s) => s.status === "mine")?.seatNumber ?? null;

    return jsonResponse({
      selectionOpen: open,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        seatNumber: mySeat,
      },
      seats,
    });
  }

  // POST /api/seats/:number/select
  const selectMatch = path.match(/^\/api\/seats\/(\d{1,2})\/select$/);
  if (selectMatch && method === "POST") {
    const seatNumber = Number(selectMatch[1]);
    if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > 44) {
      return jsonResponse({ error: "Número de poltrona inválido." }, 400);
    }

    const open = await isSelectionOpen(db);
    if (!open && user.role !== "admin") {
      return jsonResponse(
        { error: "A escolha de assentos está temporariamente fechada pela coordenação." },
        403
      );
    }

    const currentSeat = await getUserSeatNumber(db, user.id);
    if (currentSeat === seatNumber) {
      return jsonResponse({ ok: true, seatNumber });
    }

    // Atomic swap inside a single D1 batch transaction:
    // Statement 1 clears user's old seat ONLY IF target seat is currently free and unblocked.
    // Statement 2 claims the target seat if still free and unblocked.
    const batchResults = await db.batch([
      db
        .prepare(
          `UPDATE seats
           SET passenger_id = NULL, reserved_at = NULL, reserved_by = NULL
           WHERE passenger_id = ?
             AND EXISTS (
               SELECT 1 FROM seats
               WHERE seat_number = ? AND passenger_id IS NULL AND blocked = 0
             )`
        )
        .bind(user.id, seatNumber),
      db
        .prepare(
          `UPDATE seats
           SET passenger_id = ?, reserved_at = datetime('now'), reserved_by = ?
           WHERE seat_number = ? AND passenger_id IS NULL AND blocked = 0`
        )
        .bind(user.id, "self", seatNumber),
    ]);

    const claimChanges = batchResults[1]?.meta?.changes ?? 0;
    if (claimChanges === 0) {
      return jsonResponse(
        { error: "Esta poltrona já está ocupada ou bloqueada. Escolha outra disponível." },
        409
      );
    }

    console.log(
      JSON.stringify({
        event: "seat_selected",
        passengerId: user.id,
        fromSeat: currentSeat,
        toSeat: seatNumber,
      })
    );

    return jsonResponse({ ok: true, seatNumber });
  }

  // DELETE /api/seats/mine
  if (path === "/api/seats/mine" && method === "DELETE") {
    const open = await isSelectionOpen(db);
    if (!open && user.role !== "admin") {
      return jsonResponse(
        { error: "A troca de assentos está fechada pela coordenação." },
        403
      );
    }

    await db
      .prepare(
        "UPDATE seats SET passenger_id = NULL, reserved_at = NULL, reserved_by = NULL WHERE passenger_id = ?"
      )
      .bind(user.id)
      .run();

    console.log(JSON.stringify({ event: "seat_released", passengerId: user.id }));
    return jsonResponse({ ok: true });
  }

  // Admin routes below
  if (path.startsWith("/api/admin/")) {
    if (user.role !== "admin") {
      return jsonResponse({ error: "Acesso restrito aos administradores." }, 403);
    }

    // GET /api/admin/overview
    if (path === "/api/admin/overview" && method === "GET") {
      const [passengersRes, seatsRes, open] = await Promise.all([
        db
          .prepare(
            `SELECT p.id, p.name, p.phone, p.role, p.created_at,
                    s.seat_number, s.reserved_at
             FROM passengers p
             LEFT JOIN seats s ON s.passenger_id = p.id
             ORDER BY p.role DESC, p.normalized_name ASC`
          )
          .all<{
            id: number;
            name: string;
            phone: string;
            role: "passenger" | "admin";
            created_at: string;
            seat_number: number | null;
            reserved_at: string | null;
          }>(),
        db
          .prepare(
            `SELECT s.seat_number, s.passenger_id, s.reserved_at, s.reserved_by, s.blocked, s.block_reason,
                    p.name AS passenger_name, p.phone AS passenger_phone, p.role AS passenger_role
             FROM seats s
             LEFT JOIN passengers p ON p.id = s.passenger_id
             ORDER BY s.seat_number ASC`
          )
          .all<SeatRow>(),
        isSelectionOpen(db),
      ]);

      return jsonResponse({
        selectionOpen: open,
        passengers: (passengersRes.results ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          phone: p.phone,
          role: p.role,
          seatNumber: p.seat_number,
          reservedAt: p.reserved_at,
          createdAt: p.created_at,
        })),
        seats: (seatsRes.results ?? []).map((s) => ({
          seatNumber: s.seat_number,
          passengerId: s.passenger_id,
          passengerName: s.passenger_name,
          passengerPhone: s.passenger_phone,
          reservedAt: s.reserved_at,
          reservedBy: s.reserved_by,
          blocked: Boolean(s.blocked),
          blockReason: s.block_reason,
        })),
      });
    }

    // PATCH /api/admin/settings
    if (path === "/api/admin/settings" && method === "PATCH") {
      const body = await readJsonBody<{ selectionOpen?: boolean }>(request);
      if (typeof body?.selectionOpen !== "boolean") {
        return jsonResponse({ error: "Parâmetro selectionOpen inválido." }, 400);
      }

      await db
        .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('selection_open', ?)")
        .bind(body.selectionOpen ? "true" : "false")
        .run();

      console.log(
        JSON.stringify({
          event: "admin_settings_updated",
          adminId: user.id,
          selectionOpen: body.selectionOpen,
        })
      );

      return jsonResponse({ ok: true, selectionOpen: body.selectionOpen });
    }

    // POST /api/admin/passengers
    if (path === "/api/admin/passengers" && method === "POST") {
      const body = await readJsonBody<{ name?: string; phone?: string; role?: string }>(request);
      const name = body?.name?.trim() ?? "";
      const phone = normalizePhone(body?.phone ?? "");
      const role: "passenger" | "admin" = body?.role === "admin" ? "admin" : "passenger";

      if (name.length < 2 || phone.length < 8) {
        return jsonResponse({ error: "Informe um nome válido e telefone com DDD." }, 400);
      }

      const norm = normalizeName(name);
      try {
        const res = await db
          .prepare(
            "INSERT INTO passengers (name, normalized_name, phone, role) VALUES (?, ?, ?, ?)"
          )
          .bind(name, norm, phone, role)
          .run();

        console.log(
          JSON.stringify({ event: "admin_passenger_added", adminId: user.id, name, role })
        );

        return jsonResponse(
          { ok: true, id: res.meta.last_row_id, name, phone, role },
          201
        );
      } catch {
        return jsonResponse(
          { error: "Já existe um passageiro cadastrado com esse mesmo nome e telefone." },
          409
        );
      }
    }

    // POST /api/admin/passengers/bulk
    if (path === "/api/admin/passengers/bulk" && method === "POST") {
      const body = await readJsonBody<{ text?: string }>(request);
      if (!body?.text || !body.text.trim()) {
        return jsonResponse({ error: "Cole a lista de passageiros para importar." }, 400);
      }

      const lines = body.text.split(/\r?\n/);
      let added = 0;
      let skipped = 0;
      const errors: string[] = [];

      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i].trim();
        if (!raw || raw.startsWith("#")) continue;

        const parsed = parseBulkLine(raw);
        if (!parsed) {
          errors.push(`Linha ${i + 1}: "${raw}" (use: Nome - Telefone)`);
          continue;
        }

        const norm = normalizeName(parsed.name);
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO passengers (name, normalized_name, phone, role)
             VALUES (?, ?, ?, ?)`
          )
          .bind(parsed.name, norm, parsed.phone, parsed.role)
          .run();

        if ((res.meta.changes ?? 0) > 0) {
          added++;
        } else {
          skipped++;
        }
      }

      console.log(
        JSON.stringify({
          event: "admin_bulk_import",
          adminId: user.id,
          added,
          skipped,
          errorCount: errors.length,
        })
      );

      return jsonResponse({ ok: true, added, skipped, errors });
    }

    // PATCH /api/admin/passengers/:id
    const passengerPatchMatch = path.match(/^\/api\/admin\/passengers\/(\d+)$/);
    if (passengerPatchMatch && method === "PATCH") {
      const id = Number(passengerPatchMatch[1]);
      const body = await readJsonBody<{ name?: string; phone?: string; role?: string }>(request);

      const existing = await db
        .prepare("SELECT id, name, phone, role FROM passengers WHERE id = ?")
        .bind(id)
        .first<PassengerRow>();
      if (!existing) {
        return jsonResponse({ error: "Passageiro não encontrado." }, 404);
      }

      const newName = body?.name ? body.name.trim() : existing.name;
      const newPhone = body?.phone ? normalizePhone(body.phone) : existing.phone;
      const newRole: "passenger" | "admin" =
        body?.role === "admin" || body?.role === "passenger" ? body.role : existing.role;

      if (newName.length < 2 || newPhone.length < 8) {
        return jsonResponse({ error: "Nome ou telefone inválido." }, 400);
      }

      if (existing.id === user.id && newRole !== "admin") {
        return jsonResponse({ error: "Você não pode remover seu próprio acesso de ADM." }, 400);
      }

      try {
        await db
          .prepare(
            "UPDATE passengers SET name = ?, normalized_name = ?, phone = ?, role = ? WHERE id = ?"
          )
          .bind(newName, normalizeName(newName), newPhone, newRole, id)
          .run();
        return jsonResponse({ ok: true });
      } catch {
        return jsonResponse(
          { error: "Já existe outro passageiro com este mesmo nome e telefone." },
          409
        );
      }
    }

    // DELETE /api/admin/passengers/:id
    const passengerDelMatch = path.match(/^\/api\/admin\/passengers\/(\d+)$/);
    if (passengerDelMatch && method === "DELETE") {
      const id = Number(passengerDelMatch[1]);
      if (id === user.id) {
        return jsonResponse({ error: "Você não pode excluir seu próprio usuário." }, 400);
      }

      await db.batch([
        db
          .prepare(
            "UPDATE seats SET passenger_id = NULL, reserved_at = NULL, reserved_by = NULL WHERE passenger_id = ?"
          )
          .bind(id),
        db.prepare("DELETE FROM sessions WHERE passenger_id = ?").bind(id),
        db.prepare("DELETE FROM passengers WHERE id = ?").bind(id),
      ]);

      console.log(
        JSON.stringify({ event: "admin_passenger_deleted", adminId: user.id, targetId: id })
      );

      return jsonResponse({ ok: true });
    }

    // POST /api/admin/seats/:number/assign
    const assignMatch = path.match(/^\/api\/admin\/seats\/(\d{1,2})\/assign$/);
    if (assignMatch && method === "POST") {
      const seatNumber = Number(assignMatch[1]);
      if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > 44) {
        return jsonResponse({ error: "Poltrona inválida." }, 400);
      }

      const body = await readJsonBody<{ passengerId: number | null }>(request);
      if (!body || (body.passengerId !== null && !Number.isInteger(body.passengerId))) {
        return jsonResponse({ error: "Passageiro inválido." }, 400);
      }

      if (body.passengerId === null) {
        await db
          .prepare(
            "UPDATE seats SET passenger_id = NULL, reserved_at = NULL, reserved_by = NULL WHERE seat_number = ?"
          )
          .bind(seatNumber)
          .run();
        return jsonResponse({ ok: true });
      }

      const targetPassenger = await db
        .prepare("SELECT id, name FROM passengers WHERE id = ?")
        .bind(body.passengerId)
        .first<{ id: number; name: string }>();

      if (!targetPassenger) {
        return jsonResponse({ error: "Passageiro não encontrado." }, 404);
      }

      await db.batch([
        db
          .prepare(
            "UPDATE seats SET passenger_id = NULL, reserved_at = NULL, reserved_by = NULL WHERE passenger_id = ?"
          )
          .bind(body.passengerId),
        db
          .prepare(
            `UPDATE seats
             SET passenger_id = ?, reserved_at = datetime('now'), reserved_by = ?, blocked = 0, block_reason = NULL
             WHERE seat_number = ?`
          )
          .bind(body.passengerId, `ADM: ${user.name}`, seatNumber),
      ]);

      console.log(
        JSON.stringify({
          event: "admin_seat_assigned",
          adminId: user.id,
          seatNumber,
          passengerId: body.passengerId,
        })
      );

      return jsonResponse({ ok: true });
    }

    // POST /api/admin/seats/:number/block
    const blockMatch = path.match(/^\/api\/admin\/seats\/(\d{1,2})\/block$/);
    if (blockMatch && method === "POST") {
      const seatNumber = Number(blockMatch[1]);
      if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > 44) {
        return jsonResponse({ error: "Poltrona inválida." }, 400);
      }

      const body = await readJsonBody<{ blocked?: boolean; reason?: string }>(request);
      if (typeof body?.blocked !== "boolean") {
        return jsonResponse({ error: "Parâmetro blocked inválido." }, 400);
      }

      if (body.blocked) {
        await db
          .prepare(
            `UPDATE seats
             SET blocked = 1, block_reason = ?, passenger_id = NULL, reserved_at = NULL, reserved_by = NULL
             WHERE seat_number = ?`
          )
          .bind(body.reason?.trim() || "Reservado pela coordenação", seatNumber)
          .run();
      } else {
        await db
          .prepare("UPDATE seats SET blocked = 0, block_reason = NULL WHERE seat_number = ?")
          .bind(seatNumber)
          .run();
      }

      return jsonResponse({ ok: true });
    }
  }

  return jsonResponse({ error: "Rota não encontrada." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        console.error(
          JSON.stringify({
            event: "api_error",
            path: url.pathname,
            method: request.method,
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return jsonResponse({ error: "Erro interno no servidor. Tente novamente." }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
