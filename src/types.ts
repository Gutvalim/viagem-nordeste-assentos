export type UserRole = "passenger" | "admin";

export interface AuthUser {
  id: number;
  name: string;
  role: UserRole;
  seatNumber: number | null;
}

export type SeatStatus = "available" | "mine" | "occupied" | "blocked";

export interface SeatInfo {
  seatNumber: number;
  status: SeatStatus;
  occupantFirstName: string | null;
  occupantShortName: string | null;
  occupantName: string | null;
  occupantPhone: string | null;
  occupantId: number | null;
  reservedAt: string | null;
  blockReason: string | null;
}

export interface SeatsResponse {
  selectionOpen: boolean;
  user: AuthUser;
  seats: SeatInfo[];
}

export interface AdminPassenger {
  id: number;
  name: string;
  phone: string;
  role: UserRole;
  seatNumber: number | null;
  reservedAt: string | null;
  createdAt: string;
}

export interface AdminSeat {
  seatNumber: number;
  passengerId: number | null;
  passengerName: string | null;
  passengerPhone: string | null;
  reservedAt: string | null;
  reservedBy: string | null;
  blocked: boolean;
  blockReason: string | null;
}

export interface AdminOverviewResponse {
  selectionOpen: boolean;
  passengers: AdminPassenger[];
  seats: AdminSeat[];
}

export interface BulkImportResponse {
  ok: boolean;
  added: number;
  skipped: number;
  errors: string[];
}
