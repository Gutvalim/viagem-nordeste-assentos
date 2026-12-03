import { useMemo, useState, type FormEvent } from "react";
import {
  Users,
  Armchair,
  UserPlus,
  Upload,
  Download,
  Printer,
  Copy,
  Check,
  Lock,
  Unlock,
  Trash2,
  Shield,
  Search,
  RefreshCw,
} from "lucide-react";
import { api } from "../api";
import {
  applyPhoneInputMask,
  formatPhoneBR,
  formatSeatNumber,
  getSeatMeta,
} from "../shared/busLayout";
import type { AdminOverviewResponse, AuthUser, UserRole } from "../types";

interface AdminPanelProps {
  currentUser: AuthUser;
  overview: AdminOverviewResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: "success" | "error") => void;
}

export function AdminPanel({
  currentUser,
  overview,
  loading,
  onRefresh,
  onToast,
}: AdminPanelProps) {
  const [subTab, setSubTab] = useState<"seats" | "passengers">("seats");
  const [seatFilter, setSeatFilter] = useState<"all" | "occupied" | "available">("all");
  const [search, setSearch] = useState("");
  const [copiedWpp, setCopiedWpp] = useState(false);

  // Add single passenger state
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("passenger");
  const [addingSingle, setAddingSingle] = useState(false);

  // Bulk import state
  const [bulkText, setBulkText] = useState("");
  const [importingBulk, setImportingBulk] = useState(false);
  const [bulkReport, setBulkReport] = useState<{
    added: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const passengers = overview?.passengers ?? [];
  const seats = overview?.seats ?? [];
  const selectionOpen = overview?.selectionOpen ?? true;

  const stats = useMemo(() => {
    const occupiedSeats = seats.filter((s) => s.passengerId !== null).length;
    const blockedSeats = seats.filter((s) => s.blocked).length;
    const freeSeats = seats.length - occupiedSeats - blockedSeats;
    const unassignedPassengers = passengers.filter((p) => p.seatNumber === null).length;
    return {
      totalPassengers: passengers.length,
      occupiedSeats,
      blockedSeats,
      freeSeats,
      unassignedPassengers,
    };
  }, [passengers, seats]);

  const filteredSeats = useMemo(() => {
    return seats.filter((s) => {
      if (seatFilter === "occupied") return s.passengerId !== null;
      if (seatFilter === "available") return s.passengerId === null && !s.blocked;
      return true;
    });
  }, [seats, seatFilter]);

  const filteredPassengers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return passengers;
    return passengers.filter(
      (p) => p.name.toLowerCase().includes(q) || p.phone.includes(q.replace(/\D/g, ""))
    );
  }, [passengers, search]);

  async function handleToggleSelectionOpen() {
    try {
      await api.adminUpdateSettings(!selectionOpen);
      await onRefresh();
      onToast(
        !selectionOpen
          ? "Escolha de assentos ABERTA para os passageiros."
          : "Escolha de assentos FECHADA para os passageiros."
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao atualizar configuração.", "error");
    }
  }

  async function handleAssignSeat(seatNumber: number, passengerId: number | null) {
    try {
      await api.adminAssignSeat(seatNumber, passengerId);
      await onRefresh();
      onToast(
        passengerId
          ? `Poltrona ${formatSeatNumber(seatNumber)} atualizada!`
          : `Poltrona ${formatSeatNumber(seatNumber)} liberada!`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao alterar poltrona.", "error");
    }
  }

  async function handleToggleBlock(seatNumber: number, blocked: boolean) {
    try {
      await api.adminBlockSeat(seatNumber, blocked);
      await onRefresh();
      onToast(
        blocked
          ? `Poltrona ${formatSeatNumber(seatNumber)} bloqueada.`
          : `Poltrona ${formatSeatNumber(seatNumber)} desbloqueada.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao bloquear poltrona.", "error");
    }
  }

  async function handleAddPassenger(e: FormEvent) {
    e.preventDefault();
    if (newName.trim().length < 2 || newPhone.replace(/\D/g, "").length < 8) {
      onToast("Informe nome e telefone com DDD.", "error");
      return;
    }
    setAddingSingle(true);
    try {
      await api.adminAddPassenger(newName.trim(), newPhone, newRole);
      setNewName("");
      setNewPhone("");
      setNewRole("passenger");
      await onRefresh();
      onToast("Passageiro cadastrado com sucesso!");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao cadastrar passageiro.", "error");
    } finally {
      setAddingSingle(false);
    }
  }

  async function handleBulkImport(e: FormEvent) {
    e.preventDefault();
    if (!bulkText.trim()) return;
    setImportingBulk(true);
    setBulkReport(null);
    try {
      const res = await api.adminBulkImport(bulkText);
      setBulkReport({ added: res.added, skipped: res.skipped, errors: res.errors });
      if (res.added > 0) {
        setBulkText("");
      }
      await onRefresh();
      onToast(`Importação concluída: ${res.added} adicionado(s)!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro na importação.", "error");
    } finally {
      setImportingBulk(false);
    }
  }

  async function handleToggleAdmin(id: number, currentRole: UserRole) {
    try {
      await api.adminUpdatePassenger(id, {
        role: currentRole === "admin" ? "passenger" : "admin",
      });
      await onRefresh();
      onToast("Permissão atualizada!");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao atualizar permissão.", "error");
    }
  }

  async function handleDeletePassenger(id: number, name: string) {
    if (!window.confirm(`Remover "${name}" da lista da viagem?`)) return;
    try {
      await api.adminDeletePassenger(id);
      await onRefresh();
      onToast(`"${name}" removido(a) da lista.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Erro ao remover passageiro.", "error");
    }
  }

  function handleExportCsv() {
    const header = ["Poltrona", "Posição", "Lado", "Status", "Passageiro", "Telefone"];
    const rows = seats.map((s) => {
      const meta = getSeatMeta(s.seatNumber);
      const status = s.blocked
        ? "Bloqueado"
        : s.passengerName
          ? "Ocupado"
          : "Disponível";
      return [
        meta.label,
        meta.position,
        meta.side,
        status,
        s.passengerName ?? (s.blocked ? s.blockReason ?? "" : ""),
        s.passengerPhone ? formatPhoneBR(s.passengerPhone) : "",
      ];
    });

    const csvLines = [header, ...rows].map((cols) =>
      cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")
    );
    const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mapa-onibus-viagem-sertao.csv";
    a.click();
    URL.revokeObjectURL(url);
    onToast("Arquivo CSV baixado!");
  }

  async function handleCopyWhatsApp() {
    const lines: string[] = [
      "*🚌 MAPA DO ÔNIBUS — JESUS AMA O SERTÃO*",
      `Lourdes Tur LD • ${stats.occupiedSeats}/44 poltronas ocupadas`,
      "",
    ];

    for (const s of seats) {
      const meta = getSeatMeta(s.seatNumber);
      const pos = meta.position === "Janela" ? "J" : "C";
      if (s.passengerName) {
        lines.push(`*${meta.label}* (${pos}) — ${s.passengerName}`);
      } else if (s.blocked) {
        lines.push(`*${meta.label}* (${pos}) — 🔒 ${s.blockReason || "Bloqueado"}`);
      } else {
        lines.push(`*${meta.label}* (${pos}) — _Livre_`);
      }
    }

    const withoutSeat = passengers.filter((p) => p.seatNumber === null);
    if (withoutSeat.length > 0) {
      lines.push("", `*⏳ Ainda sem poltrona (${withoutSeat.length}):*`);
      for (const p of withoutSeat) {
        lines.push(`• ${p.name}`);
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedWpp(true);
      onToast("Lista copiada para o WhatsApp!");
      setTimeout(() => setCopiedWpp(false), 2500);
    } catch {
      onToast("Não foi possível copiar automaticamente.", "error");
    }
  }

  return (
    <div className="admin-shell">
      {/* KPI Cards */}
      <section className="kpi-grid no-print">
        <div className="kpi-card">
          <span className="kpi-label">Poltronas Ocupadas</span>
          <strong className="kpi-value">
            {stats.occupiedSeats} <small>/ 44</small>
          </strong>
        </div>
        <div className="kpi-card kpi-green">
          <span className="kpi-label">Poltronas Livres</span>
          <strong className="kpi-value">{stats.freeSeats}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Passageiros Cadastrados</span>
          <strong className="kpi-value">{stats.totalPassengers}</strong>
        </div>
        <div className="kpi-card kpi-amber">
          <span className="kpi-label">Sem Assento Ainda</span>
          <strong className="kpi-value">{stats.unassignedPassengers}</strong>
        </div>
      </section>

      {/* Admin Toolbar */}
      <section className="admin-toolbar no-print">
        <div className="admin-subtabs">
          <button
            type="button"
            className={`subtab-btn ${subTab === "seats" ? "active" : ""}`}
            onClick={() => setSubTab("seats")}
          >
            <Armchair size={16} />
            <span>Lista de Poltronas (01–44)</span>
          </button>
          <button
            type="button"
            className={`subtab-btn ${subTab === "passengers" ? "active" : ""}`}
            onClick={() => setSubTab("passengers")}
          >
            <Users size={16} />
            <span>Passageiros &amp; Importação ({stats.totalPassengers})</span>
          </button>
        </div>

        <div className="admin-actions">
          <button
            type="button"
            className={`btn-toggle-lock ${selectionOpen ? "is-open" : "is-locked"}`}
            onClick={handleToggleSelectionOpen}
          >
            {selectionOpen ? <Unlock size={15} /> : <Lock size={15} />}
            <span>{selectionOpen ? "Escolha Aberta" : "Escolha Fechada"}</span>
          </button>

          <button type="button" className="btn-outline" onClick={handleCopyWhatsApp}>
            {copiedWpp ? <Check size={15} /> : <Copy size={15} />}
            <span>{copiedWpp ? "Copiado!" : "Copiar WhatsApp"}</span>
          </button>

          <button type="button" className="btn-outline" onClick={handleExportCsv}>
            <Download size={15} />
            <span>CSV / Excel</span>
          </button>

          <button type="button" className="btn-outline" onClick={() => window.print()}>
            <Printer size={15} />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            className="btn-icon-only"
            onClick={onRefresh}
            disabled={loading}
            title="Atualizar dados"
          >
            <RefreshCw size={16} className={loading ? "spin" : ""} />
          </button>
        </div>
      </section>

      {/* Print-only Header */}
      <div className="print-only print-header">
        <h1>LOURDES TUR — MAPA DO ÔNIBUS LD (44 LUGARES)</h1>
        <p>Viagem Missionária: Jesus Ama o Sertão — Até o Último Povoado</p>
      </div>

      {/* SubTab 1: Seats Table */}
      {subTab === "seats" && (
        <section className="admin-card">
          <div className="admin-card-head no-print">
            <h3>Ocupação por Poltrona</h3>
            <div className="filter-pills">
              <button
                type="button"
                className={`pill-btn ${seatFilter === "all" ? "active" : ""}`}
                onClick={() => setSeatFilter("all")}
              >
                Todas (44)
              </button>
              <button
                type="button"
                className={`pill-btn ${seatFilter === "occupied" ? "active" : ""}`}
                onClick={() => setSeatFilter("occupied")}
              >
                Ocupadas ({stats.occupiedSeats})
              </button>
              <button
                type="button"
                className={`pill-btn ${seatFilter === "available" ? "active" : ""}`}
                onClick={() => setSeatFilter("available")}
              >
                Livres ({stats.freeSeats})
              </button>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Poltrona</th>
                  <th>Posição</th>
                  <th>Status</th>
                  <th>Passageiro</th>
                  <th>Telefone</th>
                  <th className="no-print">Atribuir / Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredSeats.map((s) => {
                  const meta = getSeatMeta(s.seatNumber);
                  return (
                    <tr key={s.seatNumber}>
                      <td>
                        <span className="seat-chip">{meta.label}</span>
                      </td>
                      <td>
                        {meta.position} <span className="muted-inline">({meta.side[0]})</span>
                      </td>
                      <td>
                        {s.blocked ? (
                          <span className="status-badge badge-blocked">Bloqueada</span>
                        ) : s.passengerName ? (
                          <span className="status-badge badge-occupied">Ocupada</span>
                        ) : (
                          <span className="status-badge badge-available">Livre</span>
                        )}
                      </td>
                      <td>
                        <strong>
                          {s.passengerName ?? (s.blocked ? s.blockReason || "Bloqueada" : "—")}
                        </strong>
                      </td>
                      <td className="mono-cell">
                        {s.passengerPhone ? formatPhoneBR(s.passengerPhone) : "—"}
                      </td>
                      <td className="no-print">
                        <div className="table-row-actions">
                          <select
                            className="seat-assign-select"
                            aria-label={`Atribuir passageiro à poltrona ${meta.label}`}
                            value={s.passengerId ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleAssignSeat(s.seatNumber, val ? Number(val) : null);
                            }}
                          >
                            <option value="">— Livre —</option>
                            {passengers.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.seatNumber && p.seatNumber !== s.seatNumber
                                  ? ` (poltrona ${formatSeatNumber(p.seatNumber)})`
                                  : ""}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            className="btn-xs-outline"
                            title={s.blocked ? "Desbloquear poltrona" : "Bloquear poltrona"}
                            onClick={() => handleToggleBlock(s.seatNumber, !s.blocked)}
                          >
                            {s.blocked ? <Unlock size={13} /> : <Lock size={13} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SubTab 2: Passengers & Bulk Import */}
      {subTab === "passengers" && (
        <div className="passengers-grid">
          <div className="passengers-forms-col">
            {/* Single Add */}
            <section className="admin-card">
              <h3>
                <UserPlus size={18} /> Cadastrar Passageiro
              </h3>
              <form onSubmit={handleAddPassenger} className="stacked-form">
                <div className="field-group">
                  <label htmlFor="adm-name">Nome</label>
                  <input
                    id="adm-name"
                    type="text"
                    placeholder="Nome completo"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="adm-phone">Telefone com DDD</label>
                  <input
                    id="adm-phone"
                    type="tel"
                    inputMode="numeric"
                    placeholder="(27) 99999-9999"
                    value={newPhone}
                    onChange={(e) => setNewPhone(applyPhoneInputMask(e.target.value))}
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="adm-role">Perfil</label>
                  <select
                    id="adm-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="passenger">Passageiro</option>
                    <option value="admin">Administrador (ADM)</option>
                  </select>
                </div>
                <button type="submit" className="btn-primary" disabled={addingSingle}>
                  {addingSingle ? "Cadastrando..." : "Adicionar à lista"}
                </button>
              </form>
            </section>

            {/* Bulk Import */}
            <section className="admin-card">
              <h3>
                <Upload size={18} /> Importar Lista em Massa
              </h3>
              <p className="card-helper">
                Cole uma pessoa por linha no formato <code>Nome - Telefone</code> (também aceita
                vírgula ou ponto e vírgula).
              </p>
              <form onSubmit={handleBulkImport} className="stacked-form">
                <textarea
                  rows={6}
                  placeholder={
                    "João Silva - 27999998888\nMaria Oliveira - (27) 98888-7777\nPedro Santos, 27 97777-6666"
                  }
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-secondary"
                  disabled={importingBulk || !bulkText.trim()}
                >
                  {importingBulk ? "Importando..." : "Importar Lista"}
                </button>
              </form>

              {bulkReport && (
                <div className="bulk-report">
                  <p>
                    <strong>{bulkReport.added}</strong> adicionado(s),{" "}
                    <strong>{bulkReport.skipped}</strong> já existia(m).
                  </p>
                  {bulkReport.errors.length > 0 && (
                    <ul>
                      {bulkReport.errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Passengers List */}
          <section className="admin-card">
            <div className="admin-card-head">
              <h3>Lista de Passageiros ({filteredPassengers.length})</h3>
              <div className="search-wrap">
                <Search size={15} />
                <input
                  type="search"
                  placeholder="Buscar nome ou telefone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Telefone</th>
                    <th>Poltrona</th>
                    <th>Perfil</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPassengers.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.name}</strong>
                      </td>
                      <td className="mono-cell">{formatPhoneBR(p.phone)}</td>
                      <td>
                        {p.seatNumber ? (
                          <span className="seat-chip">
                            {formatSeatNumber(p.seatNumber)} (
                            {getSeatMeta(p.seatNumber).position[0]})
                          </span>
                        ) : (
                          <span className="status-badge badge-pending">Sem assento</span>
                        )}
                      </td>
                      <td>
                        {p.role === "admin" ? (
                          <span className="status-badge badge-admin">ADM</span>
                        ) : (
                          <span className="muted-inline">Passageiro</span>
                        )}
                      </td>
                      <td>
                        <div className="table-row-actions">
                          {p.id !== currentUser.id && (
                            <>
                              <button
                                type="button"
                                className="btn-xs-outline"
                                title={
                                  p.role === "admin"
                                    ? "Remover permissão ADM"
                                    : "Tornar ADM"
                                }
                                onClick={() => handleToggleAdmin(p.id, p.role)}
                              >
                                <Shield size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn-xs-danger"
                                title="Excluir passageiro"
                                onClick={() => handleDeletePassenger(p.id, p.name)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredPassengers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="empty-cell">
                        Nenhum passageiro encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
