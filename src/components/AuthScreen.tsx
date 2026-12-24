import React, { useState, useEffect } from "react";
import { User } from "../types";
import { motion, AnimatePresence } from "motion/react";
import {
  Shield,
  KeyRound,
  UserPlus,
  LogIn,
  Mail,
  CheckCircle,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Lock,
  X,
  UserRound,
  ShoppingCart,
  BarChart3,
  Layers
} from "lucide-react";
import {
  isSuperDbConfigured,
  dbSignIn,
  dbSendRegistrationOtp,
  dbVerifyRegistrationOtpAndSetup,
  dbSendPasswordResetEmail,
  dbSendPasswordRecoveryOtp,
  dbCompletePasswordRecoveryWithOtp,
  dbConfirmPasswordReset,
  normalizeUserString,
  clearAllTenantBrowserCache,
  resolveCompanyId,
  sanitizeApiErrorMessage
} from "../superdb";
import { OFFICIAL_DEFAULT_BACKGROUND } from "../utils/backgroundPreferences";
import { REMOTE_LOGOUT_NOTICE } from "../utils/activeSessions";
import nexvoltRobotMascot from "../assets/images/nexvolt_robot_mascot_1796674638553.jpg";

interface AuthScreenProps {
  onLoginSuccess: (user: User) => void;
  companyLogo?: string | null;
  companyName?: string | null;
}

interface PendingRegisterData {
  fullName: string;
  username: string;
  email: string;
  password: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({
  onLoginSuccess,
  companyLogo: propCompanyLogo,
  companyName: propCompanyName
}: AuthScreenProps) {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [companyLogo, setCompanyLogo] = useState<string | null>(propCompanyLogo || null);
  const [companyName, setCompanyName] = useState<string>(propCompanyName || "");

  // Feedback states
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // OTP Registration states
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [pendingRegister, setPendingRegister] = useState<PendingRegisterData | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot Password Modal states (2-step OTP recovery with locked email)
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState("");
  const [recoveryEmailLocked, setRecoveryEmailLocked] = useState("");
  const [recoveryOtpCode, setRecoveryOtpCode] = useState("");
  const [recoveryNewPassword, setRecoveryNewPassword] = useState("");
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState("");
  const [showRecoveryNewPassword, setShowRecoveryNewPassword] = useState(false);
  const [recoveryResendCooldown, setRecoveryResendCooldown] = useState(0);
  const [recoveryNeedsLinkFallback, setRecoveryNeedsLinkFallback] = useState(false);
  const [recoveryLinkSentMessage, setRecoveryLinkSentMessage] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  // Password Recovery (from email link) states
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState<string>("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    if (propCompanyLogo) {
      setCompanyLogo(propCompanyLogo);
    }
  }, [propCompanyLogo]);

  useEffect(() => {
    if (propCompanyName) {
      setCompanyName(propCompanyName);
    }
  }, [propCompanyName]);

  useEffect(() => {
    let active = true;
    const fetchCompanyData = async () => {
      try {
        const { getIndexedDbItem } = await import("../utils/indexedDb");
        const cached = await getIndexedDbItem<string>("NUCLEO_COMPANY_LOGO");
        if (cached && active) {
          setCompanyLogo(cached);
          return;
        }
      } catch {}

      const localLogo = localStorage.getItem("NUCLEO_COMPANY_LOGO");
      if (localLogo && active) {
        setCompanyLogo(localLogo);
        return;
      }

      const localProfile = localStorage.getItem("NUCLEO_COMPANY_PROFILE");
      if (localProfile) {
        try {
          const parsed = JSON.parse(localProfile);
          if (parsed.logo && active) setCompanyLogo(parsed.logo);
          if ((parsed.tradingName || parsed.name) && active) setCompanyName(parsed.tradingName || parsed.name);
        } catch {}
      }
    };

    fetchCompanyData();
    return () => {
      active = false;
    };
  }, []);

  // Resend OTP cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Resend recovery OTP cooldown timer
  useEffect(() => {
    if (recoveryResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setRecoveryResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [recoveryResendCooldown]);

  // Detect remote force_logout redirect notice from administrator
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const notice = window.sessionStorage.getItem("FORCE_LOGOUT_NOTICE");
      if (notice || searchParams.get("session_ended") === "remote") {
        setError(notice || REMOTE_LOGOUT_NOTICE);
        window.sessionStorage.removeItem("FORCE_LOGOUT_NOTICE");
        if (searchParams.has("session_ended")) {
          searchParams.delete("session_ended");
          const qs = searchParams.toString();
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${qs ? `?${qs}` : ""}`
          );
        }
      }
    } catch {}
  }, []);

  // Detect recovery link parameters in URL search or hash
  useEffect(() => {
    const parseRecoveryFromUrl = () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const rawHash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
        const hashParams = new URLSearchParams(rawHash);

        const urlErrorDesc = hashParams.get("error_description") || searchParams.get("error_description");
        const urlError = hashParams.get("error") || searchParams.get("error");
        const typeParam = (hashParams.get("type") || searchParams.get("type") || "").toLowerCase();
        const recoveryTok =
          hashParams.get("token") ||
          searchParams.get("token") ||
          hashParams.get("access_token") ||
          searchParams.get("access_token") ||
          "";

        if (urlError || urlErrorDesc) {
          setError(
            sanitizeApiErrorMessage(
              urlErrorDesc || urlError,
              undefined,
              "O link de recuperação é inválido ou já expirou. Solicite um novo link."
            )
          );
          window.history.replaceState(null, "", window.location.pathname);
          return;
        }

        if (recoveryTok && (typeParam === "recovery" || !typeParam)) {
          setRecoveryToken(recoveryTok);
          setIsRecoveryMode(true);
          setIsRegister(false);
          setOtpStep(false);
          setShowForgotModal(false);
          setError(null);
          setSuccess(null);
        } else if (typeParam === "recovery" && !recoveryTok) {
          setError("Link de recuperação incompleto ou expirado. Solicite um novo e-mail de recuperação.");
          window.history.replaceState(null, "", window.location.pathname);
        }
      } catch {}
    };

    parseRecoveryFromUrl();
    window.addEventListener("hashchange", parseRecoveryFromUrl);
    return () => window.removeEventListener("hashchange", parseRecoveryFromUrl);
  }, []);

  const getRegisteredUsers = (): User[] => {
    const saved = localStorage.getItem("NUCLEO_USERS");
    if (saved) {
      try {
        const parsed: User[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError("Por favor, preencha todos os campos do formulário.");
      setLoading(false);
      return;
    }

    if (isSuperDbConfigured()) {
      try {
        const prevCompanyId = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
        const { user, error: loginError } = await dbSignIn(trimmedUser, password);
        setLoading(false);
        if (loginError) {
          setError(sanitizeApiErrorMessage(loginError));
        } else if (user) {
          const nextCompanyId = resolveCompanyId(user);
          if (prevCompanyId !== nextCompanyId) {
            clearAllTenantBrowserCache({ keepAuthSession: true });
          }
          localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", nextCompanyId);
          onLoginSuccess(user);
        } else {
          setError("Erro inesperado ao realizar login.");
        }
        return;
      } catch (err: any) {
        console.error("SuperDB authentication failed:", err);
        setError(sanitizeApiErrorMessage(err?.message, undefined, "Erro de conexão com o servidor de autenticação."));
        setLoading(false);
        return;
      }
    }

    // Local compatibility fallback:
    const users = getRegisteredUsers();
    const foundUser = users.find((u) => {
      const userLogin = normalizeUserString(u.username || "");
      const userEmail = normalizeUserString(u.email || "");
      const targetLogin = normalizeUserString(trimmedUser);
      const matchesUsername = userLogin === targetLogin || userEmail === targetLogin;

      const storedPass = u.password || "";
      const [mainPass] = storedPass.split("::");
      const matchesPassword =
        Boolean(storedPass) &&
        (mainPass === password || storedPass === password);
      return matchesUsername && matchesPassword;
    });

    setLoading(false);
    if (foundUser) {
      const prevCompanyId = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
      const nextCompanyId = resolveCompanyId(foundUser);
      if (prevCompanyId !== nextCompanyId) {
        clearAllTenantBrowserCache({ keepAuthSession: false });
      }
      localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", nextCompanyId);
      onLoginSuccess(foundUser);
    } else {
      setError("Usuário ou senha incorretos. Tente novamente.");
    }
  };

  // Step 1: Validate registration inputs and trigger OTP email via /api/auth/send-otp (no DB write yet)
  const handleContinueRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedUser = username.trim();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedUser || !trimmedEmail || !password || !confirmPassword) {
      setError("Por favor, preencha todos os campos obrigatórios.");
      return;
    }

    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError("Por favor, informe um e-mail válido.");
      return;
    }

    if (password.length < 8) {
      setError("A senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setError("As senhas digitadas não coincidem.");
      return;
    }

    setLoading(true);
    try {
      const { success: otpSent, error: otpErr } = await dbSendRegistrationOtp(trimmedEmail);
      setLoading(false);

      if (!otpSent || otpErr) {
        setError(otpErr || "Não foi possível enviar o código de verificação para este e-mail.");
        return;
      }

      setPendingRegister({
        fullName: trimmedName,
        username: trimmedUser,
        email: trimmedEmail,
        password
      });
      setOtpCode("");
      setOtpStep(true);
      setResendCooldown(30);
      setError(null);
      setSuccess(`Código de 6 dígitos enviado para ${trimmedEmail}.`);
    } catch (err: any) {
      setLoading(false);
      setError(sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão ao enviar código de verificação."));
    }
  };

  // Step 2: Validate 6-digit OTP directly via SuperDB Auth SDK, set password, generate unique company_id & save profile
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!pendingRegister) {
      setOtpStep(false);
      setError("Dados do cadastro não encontrados. Preencha o formulário novamente.");
      return;
    }

    const cleanCode = otpCode.replace(/\s+/g, "").trim();
    if (cleanCode.length < 6) {
      setError("Digite o código de 6 dígitos enviado para o seu e-mail.");
      return;
    }

    setLoading(true);
    try {
      clearAllTenantBrowserCache({ keepAuthSession: false });
      const { user: verifiedUser, error: verifyErr } = await dbVerifyRegistrationOtpAndSetup({
        email: pendingRegister.email,
        code: cleanCode,
        fullName: pendingRegister.fullName,
        username: pendingRegister.username,
        password: pendingRegister.password
      });
      setLoading(false);

      if (verifyErr || !verifiedUser) {
        setError(verifyErr || "Código inválido ou expirado. Confira os 6 dígitos e tente novamente.");
        return;
      }

      const verifiedEmail = pendingRegister.email;
      setPendingRegister(null);
      setOtpStep(false);
      setOtpCode("");
      setIsRegister(false);
      setFullName("");
      setEmail("");
      setConfirmPassword("");
      setPassword("");
      setUsername(verifiedEmail);
      setError(null);
      setSuccess("E-mail verificado e cadastro finalizado com sucesso! Digite sua senha para acessar.");
    } catch (err: any) {
      setLoading(false);
      setError(sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão ao validar o código."));
    }
  };

  const handleResendOtp = async () => {
    if (!pendingRegister || resendCooldown > 0 || loading) return;
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const { success: otpSent, error: otpErr } = await dbSendRegistrationOtp(pendingRegister.email);
      setLoading(false);

      if (!otpSent || otpErr) {
        setError(otpErr || "Não foi possível reenviar o código.");
        return;
      }

      setResendCooldown(30);
      setSuccess(`Novo código enviado para ${pendingRegister.email}.`);
    } catch (err: any) {
      setLoading(false);
      setError(sanitizeApiErrorMessage(err?.message, undefined, "Erro de conexão ao reenviar código."));
    }
  };

  const resetForgotRecoveryState = (keepEmailInput = "") => {
    setForgotStep(1);
    setForgotEmail(keepEmailInput);
    setRecoveryEmailLocked("");
    setRecoveryOtpCode("");
    setRecoveryNewPassword("");
    setRecoveryConfirmPassword("");
    setShowRecoveryNewPassword(false);
    setRecoveryResendCooldown(0);
    setRecoveryNeedsLinkFallback(false);
    setRecoveryLinkSentMessage(null);
    setForgotError(null);
    setForgotSuccess(null);
  };

  const handleOpenForgotModal = () => {
    resetForgotRecoveryState(username.includes("@") ? username.trim().toLowerCase() : "");
    setShowForgotModal(true);
  };

  const handleChangeRecoveryEmail = () => {
    const previousEmail = recoveryEmailLocked;
    resetForgotRecoveryState(previousEmail);
  };

  // Etapa 1: Solicitar código OTP e travar o e-mail em recoveryEmailLocked
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setRecoveryNeedsLinkFallback(false);
    setRecoveryLinkSentMessage(null);

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setForgotError("Informe um endereço de e-mail válido.");
      return;
    }

    setForgotLoading(true);
    try {
      const { success: otpSent, error: otpErr } = await dbSendPasswordRecoveryOtp(cleanEmail);
      setForgotLoading(false);

      if (!otpSent || otpErr) {
        setForgotError(otpErr || "Não foi possível enviar o código de recuperação.");
        return;
      }

      // Trava estritamente o e-mail destinatário original do código OTP
      setRecoveryEmailLocked(cleanEmail);
      setRecoveryOtpCode("");
      setRecoveryNewPassword("");
      setRecoveryConfirmPassword("");
      setRecoveryResendCooldown(30);
      setForgotStep(2);
      setForgotSuccess(
        `Código de recuperação enviado para ${cleanEmail}. Digite o código e sua nova senha abaixo.`
      );
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão ao solicitar código de recuperação."));
    }
  };

  // Reenvio na Etapa 2 sempre travado no recoveryEmailLocked
  const handleResendRecoveryOtp = async () => {
    if (!recoveryEmailLocked || recoveryResendCooldown > 0 || forgotLoading) return;
    setForgotError(null);
    setForgotSuccess(null);
    setRecoveryNeedsLinkFallback(false);
    setRecoveryLinkSentMessage(null);
    setForgotLoading(true);
    try {
      const { success: otpSent, error: otpErr } = await dbSendPasswordRecoveryOtp(recoveryEmailLocked);
      setForgotLoading(false);

      if (!otpSent || otpErr) {
        setForgotError(otpErr || "Não foi possível reenviar o código de recuperação.");
        return;
      }

      setRecoveryResendCooldown(30);
      setForgotSuccess(`Novo código de recuperação enviado para ${recoveryEmailLocked}.`);
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(sanitizeApiErrorMessage(err?.message, undefined, "Falha ao reenviar o código."));
    }
  };

  // Etapa 2: Validar OTP + Nova Senha usando EXCLUSIVAMENTE recoveryEmailLocked
  const handleForgotVerifyAndReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setRecoveryNeedsLinkFallback(false);
    setRecoveryLinkSentMessage(null);

    if (!recoveryEmailLocked || !EMAIL_REGEX.test(recoveryEmailLocked)) {
      resetForgotRecoveryState("");
      setForgotError("E-mail de recuperação inválido. Reinicie o processo.");
      return;
    }

    const cleanCode = recoveryOtpCode.replace(/\s+/g, "").trim();
    if (cleanCode.length < 6) {
      setForgotError("Digite o código de 6 dígitos enviado para o seu e-mail.");
      return;
    }

    if (!recoveryNewPassword || recoveryNewPassword.length < 8) {
      setForgotError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setForgotError("As senhas digitadas não coincidem.");
      return;
    }

    setForgotLoading(true);
    try {
      const res = await dbCompletePasswordRecoveryWithOtp({
        lockedEmail: recoveryEmailLocked,
        otpCode: cleanCode,
        newPassword: recoveryNewPassword
      });
      setForgotLoading(false);

      if (!res.success || res.error) {
        if (res.needsResetLinkFallback) {
          setRecoveryNeedsLinkFallback(true);
        }
        setForgotError(res.error || "Não foi possível validar o código e redefinir a senha.");
        return;
      }

      const verifiedEmail = res.verifiedEmail || recoveryEmailLocked;
      setShowForgotModal(false);
      resetForgotRecoveryState("");
      setUsername(verifiedEmail);
      setPassword("");
      setError(null);
      setSuccess("Senha redefinida com sucesso! Faça login com sua nova senha.");
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão ao redefinir senha."));
    }
  };

  // Fallback opcional: enviar link oficial de redefinição estritamente para recoveryEmailLocked
  const handleSendLockedResetLink = async () => {
    if (!recoveryEmailLocked || forgotLoading) return;
    setForgotError(null);
    setRecoveryLinkSentMessage(null);
    setForgotLoading(true);
    try {
      const { success: sent, error: sendErr } = await dbSendPasswordResetEmail(recoveryEmailLocked);
      setForgotLoading(false);
      if (!sent || sendErr) {
        setForgotError(sendErr || "Não foi possível enviar o link de redefinição.");
        return;
      }
      setRecoveryLinkSentMessage(
        `Link oficial de redefinição enviado para ${recoveryEmailLocked}. Verifique sua caixa de entrada e spam.`
      );
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(sanitizeApiErrorMessage(err?.message, undefined, "Falha ao enviar o link de redefinição."));
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!recoveryToken) {
      setError("Token de recuperação ausente ou expirado. Solicite um novo link.");
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setError("As senhas digitadas não coincidem.");
      return;
    }

    setLoading(true);
    try {
      const { success: confirmOk, error: confirmErr } = await dbConfirmPasswordReset(recoveryToken, newPassword);
      setLoading(false);

      if (!confirmOk || confirmErr) {
        setError(confirmErr || "Não foi possível redefinir a senha. O link pode ter expirado.");
        return;
      }

      window.history.replaceState(null, "", window.location.pathname);
      setRecoveryToken("");
      setNewPassword("");
      setConfirmNewPassword("");
      setIsRecoveryMode(false);
      setPassword("");
      setSuccess("Nova senha salva com sucesso! Faça login para continuar.");
    } catch (err: any) {
      setLoading(false);
      setError(sanitizeApiErrorMessage(err?.message, undefined, "Erro de conexão ao salvar nova senha."));
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full max-w-[100vw] bg-[#040814] text-slate-100 flex items-center justify-center px-4 py-5 sm:px-6 md:px-10 landscape:py-2 landscape:px-4 overflow-y-auto overflow-x-hidden select-none">
      {/* Full-bleed official print-shop background */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          backgroundImage: `url(${OFFICIAL_DEFAULT_BACKGROUND})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        {/* Balanced atmospheric gradient overlays keeping plotter and shelves vibrant */}
        <div className="absolute inset-0 bg-[#05060e]/35" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#060711]/60 via-[#070814]/25 to-[#060711]/55" />
      </div>

      {/* Main Responsive Split Container:
          - Mobile Portrait: stacked (compact brand on top, card below)
          - Mobile Landscape (max-h-[500px]): 2 columns side-by-side with tight vertical rhythm
          - Desktop (lg+): spacious 2-column split matching NEXVOLT ORA layout */}
      <div className="relative z-10 w-full max-w-[1140px] mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 landscape:grid-cols-12 items-center gap-4 sm:gap-6 lg:gap-10 landscape:gap-4 min-w-0">
        {/* LEFT COLUMN: NEXVOLT ORA BRAND SHOWCASE */}
        <motion.div
          initial={{ opacity: 0, x: -18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4 }}
          className="lg:col-span-6 landscape:col-span-5 flex flex-col items-center text-center space-y-2.5 sm:space-y-4 lg:space-y-5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2"
        >
          {/* Robot Mascot + Neon Chart Frame */}
          <div className="relative group">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2 rounded-[28px] bg-gradient-to-tr from-cyan-400/50 via-blue-500/35 to-fuchsia-500/55 blur-xl opacity-80"
            />
            <div className="relative p-[2px] rounded-2xl sm:rounded-[26px] bg-gradient-to-tr from-cyan-300 via-sky-400 to-fuchsia-400 shadow-[0_0_32px_rgba(34,211,238,0.35),0_0_24px_rgba(217,70,239,0.28)]">
              <div className="w-16 h-16 sm:w-24 sm:h-24 lg:w-36 lg:h-36 [@media(orientation:landscape)_and_(max-height:520px)]:w-20 [@media(orientation:landscape)_and_(max-height:520px)]:h-20 rounded-[14px] sm:rounded-[24px] overflow-hidden bg-[#060d20]">
                <img
                  src={nexvoltRobotMascot}
                  alt="Mascote NEXVOLT ORA"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-[1.09] transition-transform duration-500 group-hover:scale-[1.13]"
                />
              </div>
            </div>
          </div>

          {/* Stylized NEXVOLT ORA Wordmark */}
          <div className="flex flex-col items-center">
            <div className="relative inline-flex items-baseline font-black italic tracking-tighter leading-none text-3xl sm:text-5xl lg:text-[56px] [@media(orientation:landscape)_and_(max-height:520px)]:text-3xl select-none drop-shadow-[0_6px_22px_rgba(0,0,0,0.75)]">
              <span className="bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
                NE
              </span>
              <span className="bg-gradient-to-tr from-fuchsia-400 via-purple-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_0_18px_rgba(192,38,211,0.75)] px-0.5">
                X
              </span>
              <span className="bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
                VOLT
              </span>
            </div>

            {/* ORA Glowing Cyan Tag */}
            <div className="mt-1 sm:mt-1.5 inline-flex items-center justify-center px-3.5 sm:px-5 py-0.5 rounded-full border border-cyan-300/85 bg-[#041427]/80 shadow-[0_0_18px_rgba(34,211,238,0.45)]">
              <span className="text-xs sm:text-base lg:text-lg [@media(orientation:landscape)_and_(max-height:520px)]:text-xs font-black italic tracking-[0.22em] text-cyan-300 leading-none">
                ORA
              </span>
            </div>

            {/* Subtitle */}
            <p className="mt-2 sm:mt-3 text-[9px] sm:text-xs lg:text-[13px] [@media(orientation:landscape)_and_(max-height:520px)]:mt-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-[9px] font-bold tracking-[0.22em] text-slate-200/95 uppercase">
              SISTEMA DE GESTÃO EMPRESARIAL
            </p>
            <div className="mt-2 w-40 sm:w-64 lg:w-72 h-px bg-gradient-to-r from-transparent via-fuchsia-400/75 to-transparent [@media(orientation:landscape)_and_(max-height:520px)]:hidden" />
          </div>

          {/* 3 Luminous Feature Items (hidden on narrow portrait phones & short landscape phones so form fits immediately) */}
          <div className="hidden lg:flex [@media(max-height:520px)]:hidden flex-col items-start gap-3 pt-1 w-full max-w-[310px]">
            <div className="flex items-center gap-3.5 w-full">
              <div className="w-10 h-10 rounded-xl bg-[#06182c]/85 border border-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.3)] flex items-center justify-center shrink-0">
                <ShoppingCart className="h-5 w-5 text-cyan-300" />
              </div>
              <span className="text-sm font-semibold text-white tracking-wide text-left">
                Sistema de Venda (PDV)
              </span>
            </div>

            <div className="flex items-center gap-3.5 w-full">
              <div className="w-10 h-10 rounded-xl bg-[#06182c]/85 border border-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.3)] flex items-center justify-center shrink-0">
                <BarChart3 className="h-5 w-5 text-cyan-300" />
              </div>
              <span className="text-sm font-semibold text-white tracking-wide text-left">
                Controle Financeiro
              </span>
            </div>

            <div className="flex items-center gap-3.5 w-full">
              <div className="w-10 h-10 rounded-xl bg-[#06182c]/85 border border-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.3)] flex items-center justify-center shrink-0">
                <Layers className="h-5 w-5 text-cyan-300" />
              </div>
              <span className="text-sm font-semibold text-white tracking-wide text-left">
                Gestão de Produtos e Estoque
              </span>
            </div>
          </div>
        </motion.div>

        {/* RIGHT COLUMN: GLASSMORPHISM NEON ACCESS CARD */}
        <motion.div
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.06 }}
          className="lg:col-span-6 landscape:col-span-7 w-full max-w-[490px] mx-auto min-w-0"
        >
          <div
            className="relative rounded-3xl sm:rounded-[34px] p-[2px]"
            style={{
              background:
                "linear-gradient(135deg, #a855f7 0%, #e879f9 30%, #ec4899 58%, #f97316 86%, #fbbf24 100%)",
              boxShadow:
                "-12px -10px 36px rgba(168, 85, 247, 0.42), 12px 12px 38px rgba(249, 115, 22, 0.34), 0 24px 60px rgba(0, 0, 0, 0.82)",
            }}
          >
            <div
              className="relative rounded-[22px] sm:rounded-[32px] px-5 py-6 sm:px-8 sm:py-8 [@media(orientation:landscape)_and_(max-height:520px)]:px-5 [@media(orientation:landscape)_and_(max-height:520px)]:py-3.5 overflow-hidden"
              style={{
                background: "rgba(8, 8, 14, 0.88)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
              }}
            >
              {/* Subtle internal ambient glows */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -left-20 w-52 h-52 rounded-full bg-purple-600/15 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 -right-20 w-52 h-52 rounded-full bg-orange-500/15 blur-3xl"
              />

              <div className="relative z-10">
                <AnimatePresence mode="wait">
                  {isRecoveryMode ? (
                    // NEW PASSWORD RECOVERY VIEW
                    <motion.div
                      key="recovery-view"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-4 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2.5"
                    >
                      <div className="text-center">
                        <h2 className="text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2.5">
                          <Lock className="h-6 w-6 text-cyan-300 shrink-0 drop-shadow-[0_0_10px_rgba(34,211,238,0.7)]" />
                          <span>Definir Nova Senha</span>
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-200/85 mt-1">
                          Crie uma nova senha de no mínimo 8 caracteres para acessar sua conta.
                        </p>
                      </div>

                      {error && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 font-medium text-xs"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                          <span className="break-words">{error}</span>
                        </motion.div>
                      )}

                      <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2">
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 text-xs font-bold text-white">
                            <KeyRound className="h-3.5 w-3.5 text-cyan-300" />
                            <span>Nova Senha *</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                              <KeyRound className="h-4 w-4" />
                            </span>
                            <input
                              type={showNewPassword ? "text" : "password"}
                              required
                              minLength={8}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Mín. 8 caract."
                              className="w-full bg-[#091224]/70 font-medium text-white placeholder-slate-400 text-sm border border-white/25 rounded-xl py-3 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 pl-10 pr-12 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword(!showNewPassword)}
                              aria-label={showNewPassword ? "Ocultar senha" : "Mostrar senha"}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-cyan-300 cursor-pointer p-1"
                            >
                              {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 text-xs font-bold text-white">
                            <CheckCircle className="h-3.5 w-3.5 text-cyan-300" />
                            <span>Confirmar Nova Senha *</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                              <CheckCircle className="h-4 w-4" />
                            </span>
                            <input
                              type={showNewPassword ? "text" : "password"}
                              required
                              minLength={8}
                              value={confirmNewPassword}
                              onChange={(e) => setConfirmNewPassword(e.target.value)}
                              placeholder="Repita a nova senha"
                              className="w-full bg-[#091224]/70 font-medium text-white placeholder-slate-400 text-sm border border-white/25 rounded-xl py-3 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 pl-10 pr-4 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-2.5 px-5 rounded-2xl font-extrabold text-white bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400 hover:brightness-110 transition-all cursor-pointer active:scale-[0.985] text-sm shadow-[0_0_24px_rgba(217,70,239,0.45)] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {loading ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          <span>{loading ? "Salvando senha..." : "Salvar Nova Senha"}</span>
                        </button>
                      </form>

                      <div className="pt-2 text-center border-t border-white/15">
                        <button
                          type="button"
                          onClick={() => {
                            window.history.replaceState(null, "", window.location.pathname);
                            setIsRecoveryMode(false);
                            setRecoveryToken("");
                            setNewPassword("");
                            setConfirmNewPassword("");
                            setError(null);
                          }}
                          className="text-xs font-semibold text-cyan-300 hover:underline transition-colors cursor-pointer bg-transparent border-none inline-flex items-center gap-1"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span>Voltar para o Login</span>
                        </button>
                      </div>
                    </motion.div>
                  ) : isRegister && otpStep && pendingRegister ? (
                    // OTP 6-DIGIT VERIFICATION VIEW
                    <motion.div
                      key="otp-verify-view"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-4 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2.5"
                    >
                      <div className="text-center space-y-1.5">
                        <div className="mx-auto w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-300/60 flex items-center justify-center text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.35)]">
                          <Shield className="w-6 h-6" />
                        </div>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-white">Confirme seu E-mail</h2>
                        <p className="text-xs text-slate-200/85 leading-relaxed">
                          Digite o código de 6 dígitos enviado para{" "}
                          <span className="font-mono text-cyan-300 font-semibold break-all">
                            {pendingRegister.email}
                          </span>
                        </p>
                      </div>

                      {error && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 font-medium text-xs"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                          <span className="break-words">{error}</span>
                        </motion.div>
                      )}

                      {success && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-medium text-xs"
                        >
                          <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                          <span className="break-words">{success}</span>
                        </motion.div>
                      )}

                      <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-white text-center">
                            Código de Verificação (6 dígitos)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9a-zA-Z]/g, "").slice(0, 6))}
                            placeholder="000000"
                            className="w-full bg-[#091224]/75 font-mono font-bold tracking-[0.5em] text-center text-xl text-cyan-300 placeholder-slate-500 border border-white/25 rounded-xl py-3 px-4 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={loading || otpCode.trim().length < 6}
                          className="w-full py-3.5 px-4 rounded-2xl font-extrabold text-white bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400 hover:brightness-110 transition-all cursor-pointer active:scale-[0.985] text-xs sm:text-sm shadow-[0_0_24px_rgba(34,211,238,0.4)] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {loading ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>{loading ? "Validando código..." : "Validar Código e Finalizar Cadastro"}</span>
                          {!loading && <ArrowRight className="w-4 h-4" />}
                        </button>
                      </form>

                      <div className="flex items-center justify-between pt-3 border-t border-white/15 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpStep(false);
                            setOtpCode("");
                            setError(null);
                            setSuccess(null);
                          }}
                          className="text-slate-300 hover:text-white transition-colors cursor-pointer bg-transparent border-none inline-flex items-center gap-1"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Alterar dados</span>
                        </button>

                        <button
                          type="button"
                          disabled={resendCooldown > 0 || loading}
                          onClick={handleResendOtp}
                          className="text-cyan-300 hover:underline font-bold bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {resendCooldown > 0 ? `Reenviar em ${resendCooldown}s` : "Reenviar código"}
                        </button>
                      </div>
                    </motion.div>
                  ) : !isRegister ? (
                    // LOGIN FORM (EXACT NEXVOLT ORA GLASSMORPHISM DESIGN)
                    <motion.div
                      key="login-view"
                      initial={{ opacity: 0, x: -16 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 16 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2.5"
                    >
                      <div className="text-center space-y-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-0.5">
                        <h2 className="text-2xl sm:text-[28px] [@media(orientation:landscape)_and_(max-height:520px)]:text-lg font-extrabold text-white inline-flex items-center justify-center gap-2.5 tracking-tight">
                          <UserRound className="h-7 w-7 [@media(orientation:landscape)_and_(max-height:520px)]:h-5 [@media(orientation:landscape)_and_(max-height:520px)]:w-5 text-[#e838f5] shrink-0 drop-shadow-[0_0_14px_rgba(232,56,245,0.9)]" />
                          <span>Iniciar Sessão</span>
                        </h2>
                        <p className="text-xs sm:text-[13px] [@media(orientation:landscape)_and_(max-height:520px)]:text-[11px] text-slate-200/90 leading-snug max-w-[330px] mx-auto">
                          Acesse a plataforma para registrar vendas, emitir comprovantes e controlar gastos.
                        </p>
                      </div>

                      {error && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 font-medium text-xs"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                          <span className="break-words">{error}</span>
                        </motion.div>
                      )}

                      {success && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-medium text-xs"
                        >
                          <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                          <span className="break-words">{success}</span>
                        </motion.div>
                      )}

                      <form
                        onSubmit={handleLogin}
                        className="space-y-4 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2.5"
                      >
                        <div className="space-y-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-1">
                          <label className="flex items-center gap-2 text-xs font-bold text-white">
                            <Mail className="h-3.5 w-3.5 text-white/95" />
                            <span>E-mail de Acesso</span>
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#c084fc] drop-shadow-[0_0_8px_rgba(192,132,252,0.65)]">
                              <Mail className="h-4 w-4" />
                            </span>
                            <input
                              type="text"
                              autoCapitalize="none"
                              autoComplete="email"
                              value={username}
                              onChange={(e) => setUsername(e.target.value)}
                              placeholder="Ex: seuemail@provedor.com"
                              className="auth-dark-input w-full bg-[#0e0e16] font-medium text-white placeholder-slate-400 text-sm border border-[#c084fc]/55 rounded-xl py-3 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 pl-10 pr-4 outline-none transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-xs font-bold text-white">
                              <Lock className="h-3.5 w-3.5 text-white/95" />
                              <span>Senha de Acesso</span>
                            </label>
                            <button
                              type="button"
                              onClick={handleOpenForgotModal}
                              className="text-xs font-bold text-[#f02cf2] hover:text-[#f580ff] hover:underline bg-transparent border-none cursor-pointer p-0 drop-shadow-[0_0_8px_rgba(240,44,242,0.45)]"
                            >
                              Esqueci minha senha
                            </button>
                          </div>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#c084fc] drop-shadow-[0_0_8px_rgba(192,132,252,0.65)]">
                              <Lock className="h-4 w-4" />
                            </span>
                            <input
                              type={showPassword ? "text" : "password"}
                              autoComplete="current-password"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Insira sua senha"
                              className="auth-dark-input w-full bg-[#0e0e16] font-medium text-white placeholder-slate-400 text-sm border border-[#c084fc]/55 rounded-xl py-3 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 pl-10 pr-12 outline-none transition-all"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300/85 hover:text-[#e879f9] cursor-pointer p-1 transition-colors"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="pt-1 [@media(orientation:landscape)_and_(max-height:520px)]:pt-0.5">
                          <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-2.5 px-5 rounded-2xl font-extrabold text-white text-sm sm:text-base hover:brightness-110 border border-white/25 transition-all cursor-pointer active:scale-[0.985] flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{
                              background:
                                "linear-gradient(90deg, #4f22f2 0%, #9b24e8 28%, #eb149a 58%, #ff6b1a 88%, #ff8a1f 100%)",
                              boxShadow:
                                "0 0 28px rgba(155, 36, 232, 0.5), 0 0 26px rgba(255, 107, 26, 0.42)",
                            }}
                          >
                            {loading ? (
                              <RefreshCw className="h-5 w-5 text-white animate-spin" />
                            ) : (
                              <LogIn className="h-5 w-5 text-white" />
                            )}
                            <span>{loading ? "Entrando..." : "Acessar o Sistema"}</span>
                          </button>
                        </div>
                      </form>

                      <div className="pt-4 [@media(orientation:landscape)_and_(max-height:520px)]:pt-2 border-t border-purple-300/20 text-center">
                        <p className="text-xs sm:text-[13px] text-slate-200/90">
                          Ainda não possui conta?{" "}
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setSuccess(null);
                              setUsername("");
                              setPassword("");
                              setConfirmPassword("");
                              setFullName("");
                              setEmail("");
                              setOtpStep(false);
                              setPendingRegister(null);
                              setIsRegister(true);
                            }}
                            className="text-[#f02cf2] hover:text-[#f580ff] hover:underline font-extrabold bg-transparent border-none cursor-pointer p-0.5 drop-shadow-[0_0_8px_rgba(240,44,242,0.45)]"
                          >
                            Criar Novo Cadastro
                          </button>
                        </p>
                      </div>
                    </motion.div>
                  ) : (
                    // REGISTER FORM (STEP 1 - SEND OTP — 15 DIAS GRÁTIS)
                    <motion.div
                      key="register-view"
                      initial={{ opacity: 0, x: 16 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -16 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-left">
                          <h2 className="text-xl sm:text-2xl [@media(orientation:landscape)_and_(max-height:520px)]:text-lg font-extrabold text-white flex items-center gap-2">
                            <UserPlus className="h-5 w-5 text-cyan-300 shrink-0 drop-shadow-[0_0_10px_rgba(34,211,238,0.8)]" />
                            <span>Criar Novo Cadastro</span>
                          </h2>
                          <p className="text-[11px] sm:text-xs text-slate-200/85 mt-0.5">
                            15 dias grátis para testar · Confirme o código enviado ao seu e-mail.
                          </p>
                        </div>
                        {companyLogo && (
                          <div className="shrink-0 hidden sm:flex items-center justify-center p-0.5">
                            <img
                              src={companyLogo}
                              alt={companyName || "Logo"}
                              className="h-10 w-10 object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        )}
                      </div>

                      {error && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 font-medium text-xs"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                          <span className="break-words">{error}</span>
                        </motion.div>
                      )}

                      {success && (
                        <motion.div
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-medium text-xs"
                        >
                          <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                          <span>{success}</span>
                        </motion.div>
                      )}

                      <form
                        onSubmit={handleContinueRegister}
                        className="space-y-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-1.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 landscape:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold text-white">
                              Nome Completo *
                            </label>
                            <input
                              type="text"
                              required
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="Ex: João da Silva"
                              className="w-full bg-[#091326]/65 font-medium text-white placeholder-slate-400 text-xs sm:text-sm border border-white/25 rounded-xl py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-1.5 px-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold text-white">
                              Usuário de Login *
                            </label>
                            <input
                              type="text"
                              required
                              value={username}
                              onChange={(e) => setUsername(e.target.value)}
                              placeholder="Ex: joaosilva"
                              className="w-full bg-[#091326]/65 font-medium text-white placeholder-slate-400 text-xs sm:text-sm border border-white/25 rounded-xl py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-1.5 px-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-white">
                            E-mail *
                          </label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                              <Mail className="h-4 w-4" />
                            </span>
                            <input
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="Ex: joao@empresa.com"
                              className="w-full bg-[#091326]/65 font-medium text-white placeholder-slate-400 text-xs sm:text-sm border border-white/25 rounded-xl py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-1.5 pl-10 pr-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold text-white">
                              Senha *
                            </label>
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Mín. 8 caract."
                              className="w-full bg-[#091326]/65 font-medium text-white placeholder-slate-400 text-xs sm:text-sm border border-white/25 rounded-xl py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-1.5 px-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold text-white">
                              Confirmar *
                            </label>
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Repita a senha"
                              className="w-full bg-[#091326]/65 font-medium text-white placeholder-slate-400 text-xs sm:text-sm border border-white/25 rounded-xl py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-1.5 px-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-3 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 px-4 rounded-2xl font-extrabold text-white bg-gradient-to-r from-[#00b4ff] via-[#8b3dff] to-[#e600c8] hover:brightness-110 border border-white/30 shadow-[0_0_24px_rgba(0,180,255,0.4)] transition-all cursor-pointer active:scale-[0.985] text-xs sm:text-sm flex items-center justify-center gap-2 mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {loading ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <ArrowRight className="h-4 w-4 shrink-0" />
                          )}
                          <span>{loading ? "Enviando código..." : "Continuar Cadastro"}</span>
                        </button>
                      </form>

                      <div className="pt-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5 border-t border-white/20 text-center">
                        <p className="text-xs text-slate-200/90">
                          Já possui uma conta?{" "}
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setSuccess(null);
                              setUsername("");
                              setPassword("");
                              setOtpStep(false);
                              setPendingRegister(null);
                              setIsRegister(false);
                            }}
                            className="text-cyan-300 hover:text-cyan-200 hover:underline font-extrabold bg-transparent border-none cursor-pointer p-0.5 text-xs"
                          >
                            Fazer Login
                          </button>
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {showForgotModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#020611]/82 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              className="w-full max-w-sm rounded-3xl p-[1.5px] bg-gradient-to-br from-cyan-300 via-fuchsia-400 to-cyan-300 shadow-[0_0_40px_rgba(34,211,238,0.3)]"
            >
              <div className="rounded-[22px] bg-[#081226]/95 backdrop-blur-xl p-6 space-y-4 relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotModal(false);
                    resetForgotRecoveryState("");
                  }}
                  aria-label="Fechar modal"
                  className="absolute right-4 top-4 text-slate-400 hover:text-white cursor-pointer bg-transparent border-none p-1"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="space-y-1 pr-6">
                  <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-cyan-300 shrink-0" />
                    <span>{forgotStep === 1 ? "Recuperar Senha" : "Validar Código e Nova Senha"}</span>
                  </h3>
                  <p className="text-xs text-slate-300/90">
                    {forgotStep === 1
                      ? "Informe o e-mail da sua conta para receber o código OTP de recuperação."
                      : "Digite o código recebido e defina a nova senha para o e-mail travado abaixo."}
                  </p>
                </div>

                {forgotError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span className="break-words">{forgotError}</span>
                  </div>
                )}

                {forgotSuccess && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                    <span className="break-words">{forgotSuccess}</span>
                  </div>
                )}

                {recoveryLinkSentMessage ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs leading-relaxed">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                      <span>{recoveryLinkSentMessage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgotModal(false);
                        resetForgotRecoveryState("");
                      }}
                      className="w-full py-2.5 px-4 rounded-xl font-bold text-slate-950 bg-cyan-300 hover:bg-cyan-200 transition-colors text-xs cursor-pointer"
                    >
                      Entendido
                    </button>
                  </div>
                ) : forgotStep === 1 ? (
                  <form onSubmit={handleForgotSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-white">
                        E-mail Cadastrado *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                          <Mail className="w-4 h-4" />
                        </span>
                        <input
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="Ex: seuemail@provedor.com"
                          className="w-full bg-[#091326]/80 font-medium text-white placeholder-slate-400 text-sm border border-white/25 rounded-xl py-2.5 pl-10 pr-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotModal(false);
                          resetForgotRecoveryState("");
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={forgotLoading}
                        className="flex-1 py-2.5 px-3 rounded-xl font-bold text-white bg-gradient-to-r from-[#e600c8] to-[#00b4ff] hover:brightness-110 text-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {forgotLoading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mail className="w-3.5 h-3.5" />
                        )}
                        <span>{forgotLoading ? "Enviando..." : "Enviar Código"}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleForgotVerifyAndReset} className="space-y-3.5">
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                        <Lock className="w-3.5 h-3.5 text-cyan-300" />
                        <span>E-mail da Solicitação (travado)</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-300/80">
                          <Mail className="w-4 h-4" />
                        </span>
                        <input
                          type="email"
                          value={recoveryEmailLocked}
                          readOnly
                          disabled
                          aria-readonly="true"
                          tabIndex={-1}
                          className="w-full bg-slate-900/90 font-mono text-xs text-cyan-200 border border-cyan-400/35 rounded-xl py-2.5 pl-10 pr-9 opacity-85 cursor-not-allowed select-none"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-cyan-300/70">
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleChangeRecoveryEmail}
                          className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 hover:underline bg-transparent border-none cursor-pointer py-0.5"
                        >
                          Trocar e-mail (reiniciar processo)
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold text-white">
                          Código OTP (6 dígitos) *
                        </label>
                        <button
                          type="button"
                          disabled={recoveryResendCooldown > 0 || forgotLoading}
                          onClick={handleResendRecoveryOtp}
                          className="text-[11px] font-semibold text-cyan-300 hover:underline bg-transparent border-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {recoveryResendCooldown > 0
                            ? `Reenviar (${recoveryResendCooldown}s)`
                            : "Reenviar código"}
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        value={recoveryOtpCode}
                        onChange={(e) =>
                          setRecoveryOtpCode(e.target.value.replace(/[^0-9a-zA-Z]/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="w-full bg-[#091326]/80 font-mono font-bold tracking-[0.45em] text-center text-lg text-cyan-300 placeholder-slate-500 border border-white/25 rounded-xl py-2.5 px-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-white">
                        Nova Senha *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                          <KeyRound className="w-4 h-4" />
                        </span>
                        <input
                          type={showRecoveryNewPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="Mín. 8 caracteres"
                          className="w-full bg-[#091326]/80 font-medium text-white placeholder-slate-400 text-sm border border-white/25 rounded-xl py-2.5 pl-10 pr-10 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRecoveryNewPassword(!showRecoveryNewPassword)}
                          aria-label={showRecoveryNewPassword ? "Ocultar senha" : "Mostrar senha"}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-cyan-300 cursor-pointer p-0.5 bg-transparent border-none"
                        >
                          {showRecoveryNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-white">
                        Confirmar Nova Senha *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300/80">
                          <CheckCircle className="w-4 h-4" />
                        </span>
                        <input
                          type={showRecoveryNewPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={recoveryConfirmPassword}
                          onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                          placeholder="Repita a nova senha"
                          className="w-full bg-[#091326]/80 font-medium text-white placeholder-slate-400 text-sm border border-white/25 rounded-xl py-2.5 pl-10 pr-3 outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                        />
                      </div>
                    </div>

                    {recoveryNeedsLinkFallback && (
                      <button
                        type="button"
                        disabled={forgotLoading}
                        onClick={handleSendLockedResetLink}
                        className="w-full py-2.5 px-3 rounded-xl font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 text-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Enviar link de redefinição para este e-mail</span>
                      </button>
                    )}

                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotModal(false);
                          resetForgotRecoveryState("");
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={forgotLoading || recoveryOtpCode.trim().length < 6}
                        className="flex-1 py-2.5 px-3 rounded-xl font-bold text-white bg-gradient-to-r from-[#e600c8] to-[#00b4ff] hover:brightness-110 text-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {forgotLoading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{forgotLoading ? "Validando..." : "Redefinir Senha"}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

