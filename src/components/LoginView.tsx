import { useState, type FormEvent } from "react";
import { Bus, Phone, User, ArrowRight, ShieldCheck, AlertCircle } from "lucide-react";
import { api } from "../api";
import { applyPhoneInputMask } from "../shared/busLayout";
import type { AuthUser } from "../types";
import { PartnerFooter } from "./PartnerFooter";

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Por favor, digite seu nome.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setError("Por favor, digite seu número de telefone com DDD.");
      return;
    }

    setLoading(true);
    try {
      const res = await api.login(name.trim(), phone);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao entrar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page-shell login-shell">
      <main className="login-main">
        <div className="login-card">
          <div className="login-art-panel">
            <img
              src="/images/sertao-hero.jpg"
              alt="Jesus Ama o Sertão - Até o Último Povoado"
              className="login-art-image"
            />
            <div className="login-art-badge">
              <Bus size={15} />
              <span>Viagem Missionária • Ônibus LD</span>
            </div>
          </div>

          <div className="login-form-panel">
            <div className="login-header">
              <span className="eyebrow-pill">Reserva de Poltronas</span>
              <h1>Escolha seu lugar no ônibus</h1>
              <p>
                Entre com o seu <strong>nome</strong> e o seu <strong>telefone</strong> cadastrado
                para marcar ou alterar o seu assento na viagem.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="login-form" noValidate>
              <div className="field-group">
                <label htmlFor="login-name">Seu nome (usuário)</label>
                <div className="input-wrap">
                  <User size={18} className="input-icon" />
                  <input
                    id="login-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Ex: Maria Silva ou Gustavo"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="login-phone">Seu telefone com DDD (senha)</label>
                <div className="input-wrap">
                  <Phone size={18} className="input-icon" />
                  <input
                    id="login-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder="(27) 99999-9999"
                    value={phone}
                    onChange={(e) => setPhone(applyPhoneInputMask(e.target.value))}
                    disabled={loading}
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="alert-error" role="alert">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className="btn-primary btn-lg" disabled={loading}>
                {loading ? (
                  <span>Verificando...</span>
                ) : (
                  <>
                    <span>Entrar e ver o mapa</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="login-tip">
              <ShieldCheck size={16} />
              <span>
                Seu telefone é usado apenas para confirmar sua identidade e não fica visível para os
                outros passageiros.
              </span>
            </div>
          </div>
        </div>
      </main>

      <PartnerFooter />
    </div>
  );
}
