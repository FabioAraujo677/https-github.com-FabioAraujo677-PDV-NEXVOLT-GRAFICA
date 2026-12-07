import React from "react";
import { User } from "../types";

interface TrialCountdownProps {
  currentUser?: User | null;
}

// A contagem regressiva discreta de 15 dias grátis agora é exibida diretamente no cabeçalho (Header.tsx)
// conectada às colunas subscription_status, trial_ends_at e paid_until de company_profile.
export const TrialCountdown: React.FC<TrialCountdownProps> = () => {
  return null;
};
