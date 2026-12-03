import { useMemo, useState } from "react";
import {
  Check,
  Lock,
  RefreshCw,
  Armchair,
  UserCheck,
  X,
  ArrowUp,
  ArrowLeft,
  Bath,
  Disc3,
  AlertTriangle,
  Unlock,
} from "lucide-react";
import {
  BUS_ROWS,
  formatPhoneBR,
  formatSeatNumber,
  getSeatMeta,
} from "../shared/busLayout";
import type { AuthUser, SeatInfo } from "../types";

interface BusMapProps {
  user: AuthUser;
  seats: SeatInfo[];
  selectionOpen: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSelectSeat: (seatNumber: number) => Promise<void>;
  onReleaseMySeat: () => Promise<void>;
  onAdminFreeSeat?: (seatNumber: number) => Promise<void>;
  onAdminToggleBlock?: (seatNumber: number, blocked: boolean, reason?: string) => Promise<void>;
}

export function BusMap({
  user,
  seats,
  selectionOpen,
  refreshing,
  onRefresh,
  onSelectSeat,
  onReleaseMySeat,
  onAdminFreeSeat,
  onAdminToggleBlock,
}: BusMapProps) {
  const [selectedSeatModal, setSelectedSeatModal] = useState<SeatInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const seatMap = useMemo(() => {
    const map = new Map<number, SeatInfo>();
    for (const s of seats) map.set(s.seatNumber, s);
    return map;
  }, [seats]);

  const stats = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let blocked = 0;
    for (const s of seats) {
      if (s.status === "available") available++;
      else if (s.status === "blocked") blocked++;
      else occupied++;
    }
    return { available, occupied, blocked, total: seats.length || 44 };
  }, [seats]);

  const mySeatMeta = user.seatNumber ? getSeatMeta(user.seatNumber) : null;
  const isAdmin = user.role === "admin";
  const canUserEdit = selectionOpen || isAdmin;

  async function handleConfirmSelect(seatNumber: number) {
    setSubmitting(true);
    try {
      await onSelectSeat(seatNumber);
      setSelectedSeatModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReleaseMine() {
    setSubmitting(true);
    try {
      await onReleaseMySeat();
      setSelectedSeatModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminFree(seatNumber: number) {
    if (!onAdminFreeSeat) return;
    setSubmitting(true);
    try {
      await onAdminFreeSeat(seatNumber);
      setSelectedSeatModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminBlock(seatNumber: number, blocked: boolean) {
    if (!onAdminToggleBlock) return;
    setSubmitting(true);
    try {
      await onAdminToggleBlock(
        seatNumber,
        blocked,
        blocked ? "Reservado pela coordenação" : undefined
      );
      setSelectedSeatModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  function renderSeatButton(seatNumber: number) {
    const info = seatMap.get(seatNumber);
    const meta = getSeatMeta(seatNumber);
    const status = info?.status ?? "available";
    const numStr = formatSeatNumber(seatNumber);

    const tooltip =
      status === "mine"
        ? `Poltrona ${numStr} (${meta.position}) — Seu assento`
        : status === "occupied"
          ? `Poltrona ${numStr} (${meta.position}) — Ocupada por ${info?.occupantName ?? ""}`
          : status === "blocked"
            ? `Poltrona ${numStr} — ${info?.blockReason || "Bloqueada"}`
            : `Poltrona ${numStr} (${meta.position}) — Disponível`;

    return (
      <button
        key={seatNumber}
        type="button"
        className={`seat-btn seat-${status}`}
        onClick={() => info && setSelectedSeatModal(info)}
        title={tooltip}
        aria-label={tooltip}
      >
        <span className="seat-headrest" aria-hidden="true" />
        <span className="seat-number">{numStr}</span>
        <span className="seat-sublabel">
          {status === "mine" ? (
            <span className="seat-mine-tag">
              <Check size={10} strokeWidth={3} /> Você
            </span>
          ) : status === "occupied" ? (
            info?.occupantFirstName ?? "Ocupado"
          ) : status === "blocked" ? (
            <Lock size={11} />
          ) : (
            meta.position === "Janela" ? "Jan." : "Corr."
          )}
        </span>
      </button>
    );
  }

  return (
    <div className="bus-page-layout">
      {/* Top summary card */}
      <section className="my-seat-banner">
        <div className="my-seat-banner-left">
          <div className={`my-seat-icon ${mySeatMeta ? "has-seat" : ""}`}>
            {mySeatMeta ? <UserCheck size={24} /> : <Armchair size={24} />}
          </div>
          <div>
            {mySeatMeta ? (
              <>
                <span className="banner-kicker">Seu assento reservado</span>
                <h2>
                  Poltrona {mySeatMeta.label}{" "}
                  <span className="seat-detail-pill">
                    {mySeatMeta.position} • Lado {mySeatMeta.side}
                  </span>
                </h2>
                <p className="banner-sub">
                  {canUserEdit
                    ? "Quer trocar? Basta tocar em qualquer poltrona verde disponível no mapa."
                    : "A troca de assentos foi encerrada pela coordenação."}
                </p>
              </>
            ) : (
              <>
                <span className="banner-kicker">Nenhum assento escolhido ainda</span>
                <h2>Escolha sua poltrona no ônibus</h2>
                <p className="banner-sub">
                  {canUserEdit
                    ? "Toque em uma poltrona verde disponível abaixo para garantir o seu lugar."
                    : "A seleção de assentos está temporariamente fechada pela coordenação."}
                </p>
              </>
            )}
          </div>
        </div>

        <div className="my-seat-banner-actions">
          {mySeatMeta && canUserEdit && (
            <button
              type="button"
              className="btn-ghost-danger"
              onClick={() => {
                const mine = seatMap.get(mySeatMeta.seatNumber);
                if (mine) setSelectedSeatModal(mine);
              }}
            >
              Liberar lugar
            </button>
          )}
          <button
            type="button"
            className="btn-outline"
            onClick={onRefresh}
            disabled={refreshing}
            title="Atualizar mapa agora"
          >
            <RefreshCw size={16} className={refreshing ? "spin" : ""} />
            <span>Atualizar</span>
          </button>
        </div>
      </section>

      {!selectionOpen && (
        <div className="notice-banner">
          <AlertTriangle size={18} />
          <span>
            {isAdmin
              ? "A escolha de assentos está fechada para passageiros (você ainda pode editar como ADM)."
              : "A escolha de assentos está fechada no momento. Fale com a coordenação caso precise trocar."}
          </span>
        </div>
      )}

      {/* Stats + Legend */}
      <section className="map-meta-bar">
        <div className="legend-items">
          <span className="legend-item">
            <i className="legend-dot dot-available" /> Disponível ({stats.available})
          </span>
          <span className="legend-item">
            <i className="legend-dot dot-mine" /> Seu assento
          </span>
          <span className="legend-item">
            <i className="legend-dot dot-occupied" /> Ocupado ({stats.occupied})
          </span>
          {stats.blocked > 0 && (
            <span className="legend-item">
              <i className="legend-dot dot-blocked" /> Bloqueado ({stats.blocked})
            </span>
          )}
        </div>
      </section>

      {/* Bus Chassis Map */}
      <section className="bus-chassis-wrap" aria-label="Mapa do Ônibus LD Lourdes Tur">
        <div className="bus-chassis">
          {/* Front Windshield Header */}
          <div className="bus-front">
            <div className="bus-windshield">
              <span className="bus-company">LOURDES TUR</span>
              <span className="bus-model">MAPA DO ÔNIBUS LD • 44 LUGARES</span>
            </div>
            <div className="bus-cab-row">
              <div className="cab-box">
                <Disc3 size={18} />
                <span>MOTORISTA</span>
              </div>
              <div className="cab-box cab-box-reserve">
                <span>MOTORISTA RESERVA</span>
              </div>
            </div>
          </div>

          {/* Column indicators */}
          <div className="bus-col-headers">
            <div className="bus-side-headers">
              <span>J</span>
              <span>C</span>
            </div>
            <div className="bus-aisle-header">CORREDOR</div>
            <div className="bus-side-headers">
              <span>C</span>
              <span>J</span>
            </div>
          </div>

          {/* 12 Rows matching official Lourdes Tur PDF */}
          <div className="bus-rows">
            {BUS_ROWS.map((row) => (
              <div key={row.rowIndex} className="bus-row">
                {/* Left side: Window (J), Aisle (C) */}
                <div className="seat-pair">
                  {renderSeatButton(row.left[0])}
                  {renderSeatButton(row.left[1])}
                </div>

                {/* Center Aisle */}
                <div className="bus-aisle" aria-hidden="true">
                  <span className="aisle-row-num">{row.rowIndex}</span>
                </div>

                {/* Right side: Aisle (C), Window (J) OR ESCADA / BANHEIRO */}
                {row.right === "ESCADA" ? (
                  <div className="bus-feature bus-stairs" aria-label="Escada de acesso">
                    <div className="stairs-arrows">
                      <ArrowLeft size={14} />
                      <ArrowUp size={14} />
                    </div>
                    <div className="stairs-label">
                      <strong>ESCADA</strong>
                      <span>Entrada</span>
                    </div>
                  </div>
                ) : row.right === "BANHEIRO" ? (
                  <div className="bus-feature bus-bathroom" aria-label="Banheiro">
                    <Bath size={18} />
                    <strong>BANHEIRO</strong>
                  </div>
                ) : (
                  <div className="seat-pair">
                    {renderSeatButton(row.right[0])}
                    {renderSeatButton(row.right[1])}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="bus-rear">
            <span>FUNDO DO ÔNIBUS</span>
          </div>
        </div>
      </section>

      {/* Seat Action Modal */}
      {selectedSeatModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setSelectedSeatModal(null);
          }}
        >
          <div className="modal-card">
            <button
              type="button"
              className="modal-close"
              onClick={() => setSelectedSeatModal(null)}
              disabled={submitting}
              aria-label="Fechar"
            >
              <X size={20} />
            </button>

            {(() => {
              const meta = getSeatMeta(selectedSeatModal.seatNumber);
              const numStr = meta.label;
              const status = selectedSeatModal.status;

              return (
                <>
                  <div className="modal-seat-header">
                    <div className={`modal-seat-badge seat-${status}`}>{numStr}</div>
                    <div>
                      <span className="modal-kicker">Poltrona {numStr}</span>
                      <h3>
                        {meta.position} • Lado {meta.side}
                      </h3>
                      <p className="modal-row-info">Fileira {meta.rowIndex} do ônibus LD</p>
                    </div>
                  </div>

                  {status === "available" && (
                    <div className="modal-body">
                      {canUserEdit ? (
                        <>
                          <p>
                            {user.seatNumber
                              ? `Você está atualmente na poltrona ${formatSeatNumber(user.seatNumber)}. Deseja trocar para a poltrona ${numStr}?`
                              : `Deseja reservar a poltrona ${numStr} (${meta.position}) para ${user.name}?`}
                          </p>
                          <div className="modal-actions">
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={submitting}
                              onClick={() => handleConfirmSelect(selectedSeatModal.seatNumber)}
                            >
                              {submitting ? "Salvando..." : `Confirmar Poltrona ${numStr}`}
                            </button>
                            <button
                              type="button"
                              className="btn-outline"
                              disabled={submitting}
                              onClick={() => setSelectedSeatModal(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </>
                      ) : (
                        <p>
                          Esta poltrona está livre, mas a seleção está fechada pela coordenação no
                          momento.
                        </p>
                      )}

                      {isAdmin && onAdminToggleBlock && (
                        <div className="modal-admin-strip">
                          <span>Ação ADM:</span>
                          <button
                            type="button"
                            className="btn-sm-outline"
                            disabled={submitting}
                            onClick={() => handleAdminBlock(selectedSeatModal.seatNumber, true)}
                          >
                            <Lock size={14} /> Bloquear poltrona
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {status === "mine" && (
                    <div className="modal-body">
                      <p>
                        Esta é a sua poltrona reservada, <strong>{user.name}</strong>!
                      </p>
                      <div className="modal-actions">
                        {canUserEdit && (
                          <button
                            type="button"
                            className="btn-danger"
                            disabled={submitting}
                            onClick={handleReleaseMine}
                          >
                            {submitting ? "Liberando..." : "Liberar minha poltrona"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={submitting}
                          onClick={() => setSelectedSeatModal(null)}
                        >
                          Manter assento
                        </button>
                      </div>
                    </div>
                  )}

                  {status === "occupied" && (
                    <div className="modal-body">
                      <div className="occupant-card">
                        <span className="occupant-label">Assento escolhido por</span>
                        <strong>{selectedSeatModal.occupantName}</strong>
                        {isAdmin && selectedSeatModal.occupantPhone && (
                          <span className="occupant-phone">
                            WhatsApp: {formatPhoneBR(selectedSeatModal.occupantPhone)}
                          </span>
                        )}
                      </div>

                      {isAdmin && onAdminFreeSeat && (
                        <div className="modal-admin-strip">
                          <span>Ação ADM:</span>
                          <button
                            type="button"
                            className="btn-sm-danger"
                            disabled={submitting}
                            onClick={() => handleAdminFree(selectedSeatModal.seatNumber)}
                          >
                            Remover da poltrona
                          </button>
                        </div>
                      )}

                      <div className="modal-actions">
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => setSelectedSeatModal(null)}
                        >
                          Fechar
                        </button>
                      </div>
                    </div>
                  )}

                  {status === "blocked" && (
                    <div className="modal-body">
                      <p>
                        <strong>Poltrona bloqueada:</strong>{" "}
                        {selectedSeatModal.blockReason || "Reservada pela coordenação."}
                      </p>
                      <div className="modal-actions">
                        {isAdmin && onAdminToggleBlock && (
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={submitting}
                            onClick={() => handleAdminBlock(selectedSeatModal.seatNumber, false)}
                          >
                            <Unlock size={15} /> Desbloquear poltrona
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => setSelectedSeatModal(null)}
                        >
                          Fechar
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
