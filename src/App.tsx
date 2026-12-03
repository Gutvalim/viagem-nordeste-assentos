import { useCallback, useEffect, useState } from "react";
import { Bus, LogOut, ShieldCheck, MapPin, CheckCircle2, AlertCircle } from "lucide-react";
import { api, ApiError } from "./api";
import { LoginView } from "./components/LoginView";
import { BusMap } from "./components/BusMap";
import { AdminPanel } from "./components/AdminPanel";
import { PartnerFooter } from "./components/PartnerFooter";
import { formatSeatNumber } from "./shared/busLayout";
import type { AdminOverviewResponse, AuthUser, SeatInfo } from "./types";

interface ToastState {
  id: number;
  message: string;
  type: "success" | "error";
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<"map" | "admin">("map");

  const [seats, setSeats] = useState<SeatInfo[]>([]);
  const [selectionOpen, setSelectionOpen] = useState(true);
  const [refreshingSeats, setRefreshingSeats] = useState(false);

  const [adminOverview, setAdminOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" = "success") => {
    const id = Date.now();
    setToast({ id, message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const loadSeats = useCallback(async (silent = false) => {
    if (!silent) setRefreshingSeats(true);
    try {
      const res = await api.getSeats();
      setSeats(res.seats);
      setSelectionOpen(res.selectionOpen);
      setUser(res.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setSeats([]);
      } else if (!silent) {
        showToast(err instanceof Error ? err.message : "Erro ao carregar mapa.", "error");
      }
    } finally {
      if (!silent) setRefreshingSeats(false);
    }
  }, [showToast]);

  const loadAdminOverview = useCallback(async () => {
    setLoadingAdmin(true);
    try {
      const data = await api.adminGetOverview();
      setAdminOverview(data);
      setSelectionOpen(data.selectionOpen);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao carregar painel ADM.", "error");
    } finally {
      setLoadingAdmin(false);
    }
  }, [showToast]);

  // Initial session check
  useEffect(() => {
    let active = true;
    api
      .getMe()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch data when logged in + subtle 15s polling for live seat updates
  useEffect(() => {
    if (!user) return;
    loadSeats();
    const interval = window.setInterval(() => {
      loadSeats(true);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [user?.id, loadSeats]);

  // Fetch admin overview when opening admin tab
  useEffect(() => {
    if (user?.role === "admin" && activeTab === "admin") {
      loadAdminOverview();
    }
  }, [user?.role, activeTab, loadAdminOverview]);

  async function handleLoginSuccess(loggedUser: AuthUser) {
    setUser(loggedUser);
    setActiveTab("map");
    showToast(`Bem-vindo(a), ${loggedUser.name}!`);
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setUser(null);
    setSeats([]);
    setAdminOverview(null);
    setActiveTab("map");
  }

  async function handleSelectSeat(seatNumber: number) {
    try {
      await api.selectSeat(seatNumber);
      await loadSeats();
      showToast(`Poltrona ${formatSeatNumber(seatNumber)} reservada com sucesso!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível reservar.", "error");
      await loadSeats(true);
    }
  }

  async function handleReleaseMySeat() {
    try {
      await api.releaseMySeat();
      await loadSeats();
      showToast("Sua poltrona foi liberada.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao liberar poltrona.", "error");
    }
  }

  async function handleAdminFreeSeat(seatNumber: number) {
    try {
      await api.adminAssignSeat(seatNumber, null);
      await loadSeats();
      if (adminOverview) await loadAdminOverview();
      showToast(`Poltrona ${formatSeatNumber(seatNumber)} liberada pelo ADM.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao liberar poltrona.", "error");
    }
  }

  async function handleAdminToggleBlock(seatNumber: number, blocked: boolean, reason?: string) {
    try {
      await api.adminBlockSeat(seatNumber, blocked, reason);
      await loadSeats();
      if (adminOverview) await loadAdminOverview();
      showToast(
        blocked
          ? `Poltrona ${formatSeatNumber(seatNumber)} bloqueada.`
          : `Poltrona ${formatSeatNumber(seatNumber)} desbloqueada.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao alterar poltrona.", "error");
    }
  }

  if (!authChecked) {
    return (
      <div className="splash-screen">
        <div className="splash-spinner" />
        <p>Carregando Viagem Missionária...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="page-shell">
      <header className="top-nav no-print">
        <div className="top-nav-inner">
          <div className="brand-block">
            <img
              src="/images/sertao-hero.jpg"
              alt="Jesus Ama o Sertão"
              className="brand-thumb"
            />
            <div>
              <strong className="brand-title">JESUS AMA O SERTÃO</strong>
              <span className="brand-sub">Até o Último Povoado • Ônibus LD</span>
            </div>
          </div>

          <div className="nav-right">
            {user.role === "admin" && (
              <nav className="mode-tabs" aria-label="Navegação principal">
                <button
                  type="button"
                  className={`mode-tab ${activeTab === "map" ? "active" : ""}`}
                  onClick={() => setActiveTab("map")}
                >
                  <Bus size={16} />
                  <span>Mapa</span>
                </button>
                <button
                  type="button"
                  className={`mode-tab ${activeTab === "admin" ? "active" : ""}`}
                  onClick={() => setActiveTab("admin")}
                >
                  <ShieldCheck size={16} />
                  <span>Painel ADM</span>
                </button>
              </nav>
            )}

            <div className="user-pill">
              <div className="user-pill-info">
                <span className="user-pill-name">{user.name}</span>
                <span className="user-pill-meta">
                  {user.role === "admin" ? "ADM" : "Passageiro"}
                  {user.seatNumber ? ` • Poltrona ${formatSeatNumber(user.seatNumber)}` : ""}
                </span>
              </div>
              <button
                type="button"
                className="logout-btn"
                onClick={handleLogout}
                title="Sair"
                aria-label="Sair da conta"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile bottom-friendly quick tab strip for admins */}
      {user.role === "admin" && (
        <div className="mobile-admin-bar no-print">
          <button
            type="button"
            className={activeTab === "map" ? "active" : ""}
            onClick={() => setActiveTab("map")}
          >
            <MapPin size={15} /> Mapa do Ônibus
          </button>
          <button
            type="button"
            className={activeTab === "admin" ? "active" : ""}
            onClick={() => setActiveTab("admin")}
          >
            <ShieldCheck size={15} /> Painel ADM
          </button>
        </div>
      )}

      <main className="main-content">
        {activeTab === "map" ? (
          <BusMap
            user={user}
            seats={seats}
            selectionOpen={selectionOpen}
            refreshing={refreshingSeats}
            onRefresh={() => loadSeats()}
            onSelectSeat={handleSelectSeat}
            onReleaseMySeat={handleReleaseMySeat}
            onAdminFreeSeat={user.role === "admin" ? handleAdminFreeSeat : undefined}
            onAdminToggleBlock={user.role === "admin" ? handleAdminToggleBlock : undefined}
          />
        ) : (
          <AdminPanel
            currentUser={user}
            overview={adminOverview}
            loading={loadingAdmin}
            onRefresh={async () => {
              await Promise.all([loadAdminOverview(), loadSeats(true)]);
            }}
            onToast={showToast}
          />
        )}
      </main>

      <PartnerFooter />

      {toast && (
        <div className={`toast toast-${toast.type} no-print`} role="status" aria-live="polite">
          {toast.type === "success" ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
