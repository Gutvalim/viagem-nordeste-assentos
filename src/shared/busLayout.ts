export type SeatPosition = "Janela" | "Corredor";
export type SeatSide = "Esquerdo" | "Direito";

export interface BusRowDefinition {
  rowIndex: number;
  left: [number, number]; // [Janela, Corredor]
  right: [number, number] | "ESCADA" | "BANHEIRO"; // [Corredor, Janela] or feature
}

/**
 * Exact layout of the Lourdes Tur LD Bus (44 seats) from the official PDF map.
 * Front: MOTORISTA (left) | MOTORISTA RESERVA (right)
 * Left columns: J (Janela) | C (Corredor)
 * Right columns: C (Corredor) | J (Janela)
 */
export const BUS_ROWS: BusRowDefinition[] = [
  { rowIndex: 1, left: [1, 2], right: [4, 3] },
  { rowIndex: 2, left: [5, 6], right: "ESCADA" },
  { rowIndex: 3, left: [9, 10], right: [8, 7] },
  { rowIndex: 4, left: [13, 14], right: [12, 11] },
  { rowIndex: 5, left: [17, 18], right: [16, 15] },
  { rowIndex: 6, left: [21, 22], right: [20, 19] },
  { rowIndex: 7, left: [25, 26], right: [24, 23] },
  { rowIndex: 8, left: [29, 30], right: [28, 27] },
  { rowIndex: 9, left: [33, 34], right: [32, 31] },
  { rowIndex: 10, left: [37, 38], right: [36, 35] },
  { rowIndex: 11, left: [41, 42], right: [40, 39] },
  { rowIndex: 12, left: [43, 44], right: "BANHEIRO" },
];

export interface SeatMeta {
  seatNumber: number;
  label: string;
  position: SeatPosition;
  side: SeatSide;
  rowIndex: number;
}

const SEAT_META_MAP = new Map<number, SeatMeta>();

for (const row of BUS_ROWS) {
  const [leftWindow, leftAisle] = row.left;
  SEAT_META_MAP.set(leftWindow, {
    seatNumber: leftWindow,
    label: String(leftWindow).padStart(2, "0"),
    position: "Janela",
    side: "Esquerdo",
    rowIndex: row.rowIndex,
  });
  SEAT_META_MAP.set(leftAisle, {
    seatNumber: leftAisle,
    label: String(leftAisle).padStart(2, "0"),
    position: "Corredor",
    side: "Esquerdo",
    rowIndex: row.rowIndex,
  });

  if (Array.isArray(row.right)) {
    const [rightAisle, rightWindow] = row.right;
    SEAT_META_MAP.set(rightAisle, {
      seatNumber: rightAisle,
      label: String(rightAisle).padStart(2, "0"),
      position: "Corredor",
      side: "Direito",
      rowIndex: row.rowIndex,
    });
    SEAT_META_MAP.set(rightWindow, {
      seatNumber: rightWindow,
      label: String(rightWindow).padStart(2, "0"),
      position: "Janela",
      side: "Direito",
      rowIndex: row.rowIndex,
    });
  }
}

export function getSeatMeta(seatNumber: number): SeatMeta {
  return (
    SEAT_META_MAP.get(seatNumber) ?? {
      seatNumber,
      label: String(seatNumber).padStart(2, "0"),
      position: seatNumber % 2 === 1 ? "Janela" : "Corredor",
      side: "Esquerdo",
      rowIndex: 1,
    }
  );
}

export function formatSeatNumber(seatNumber: number): string {
  return String(seatNumber).padStart(2, "0");
}

export function formatPhoneBR(digits: string): string {
  const d = digits.replace(/\D/g, "");
  if (d.length === 11) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return digits;
}

export function applyPhoneInputMask(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
