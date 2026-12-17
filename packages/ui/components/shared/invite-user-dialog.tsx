"use client";

/**
 * Shared invite-user dialog with two creation modes:
 *
 *   1. `email`         → POST {apiBase}/invite           (default)
 *   2. `with_password` → POST {apiBase}/create-with-password
 *
 * Mode 2 is gated by `allowInitialPassword` (default: true). Apps that
 * want only the email flow pass `allowInitialPassword={false}` to hide
 * the radio toggle and the password field.
 *
 * The dialog stays endpoint-agnostic: it builds the form data and hands
 * it to `onSubmit`. The panel inspects `data.initialPassword` to choose
 * the endpoint.
 */

import { useState, useCallback } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { useI18n } from "../i18n/i18n-context";

export interface InviteFormData {
  /** #727 — Autorizar el dominio del correo antes de invitar (solo org_admin). */
  authorizeDomain?: boolean;
  /** #727 — Alta nominal: no toca los dominios de la organización. */
  confirmaFueraDeDominio?: boolean;
  email: string;
  displayName: string;
  phoneNumber?: string;
  appRole?: string;
  /** #1047 — Apps que se conceden en el alta, con su rol (solo con `apps`). */
  apps?: Array<{ slug: string; appRoleKey: string }>;
  language?: string;
  /** When set, the panel hits /create-with-password instead of /invite. */
  initialPassword?: string;
}

export interface RoleOption {
  value: string;
  label: string;
}

/** #1047 — App de la organización que se puede conceder en el alta. */
export interface InviteAppOption {
  slug: string;
  name: string;
  roles: Array<{ key: string; label: string; isDefault?: boolean }>;
}

export interface LanguageOption {
  value: string;
  label: string;
}

interface InviteUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Devolver `{ ok: false }` deja el formulario intacto para poder reintentar. */
  onSubmit: (data: InviteFormData) => Promise<void | { ok: boolean }>;
  /** Role options. If provided, a role selector is shown. */
  roles?: RoleOption[];
  /** Hint text shown below the role selector */
  roleHint?: string;
  /**
   * #1047 — Si se pasa, el alta concede además estas apps, cada una con el rol
   * elegido. Lo usa el Admin, donde el «rol» de arriba es el de la organización
   * y sin esto la persona quedaba invitada sin ninguna app.
   */
  apps?: InviteAppOption[];
  /** Language options. If provided, a language selector is shown (used by admin). */
  languages?: LanguageOption[];
  /** Default language value */
  defaultLanguage?: string;
  /** Email placeholder (e.g. "usuario@dominio.com") */
  emailPlaceholder?: string;
  /** Whether submission is in progress (controlled externally) */
  submitting?: boolean;
  /**
   * #727/#724 — Error del último intento, mostrado DENTRO del diálogo y de
   * forma persistente.
   *
   * Antes el fallo solo salía en un toast de esquina que se borra a los cinco
   * segundos, mientras el usuario mira el formulario. El caso real: un notario
   * intentaba dar de alta a sus empleados, el alta se rechazaba porque el
   * dominio de correo no estaba autorizado, y él concluía que "el email no le
   * llega". El mensaje del servidor era correcto y explicaba dónde ir; sólo que
   * nadie lo veía. 28 notarías se quedaron sin poder incorporar a su equipo.
   */
  error?: string | null;
  /**
   * #727/#724 — Dominio que el servidor rechazó. Si se pasa, se ofrece
   * autorizarlo aquí mismo (`authorizeDomain` en el envío) en vez de mandar al
   * administrador a otra pantalla a mitad de faena. Es el patrón que ya usa el
   * alta por Telegram, que por eso no sufría este problema.
   */
  authorizeDomainOffer?: string | null;
  /**
   * #727 — El dominio ofrecido es COMPARTIDO (del Consejo, como
   * `@despacho.notariado.org`, o un correo gratuito). Cambia lo que se ofrece:
   * autorizarlo sigue siendo posible, pero hay que decir qué implica y ofrecer
   * la alternativa de invitar solo a esta persona.
   *
   * #820 — Cuidado con la redacción: un dominio autorizado NO abre la puerta a
   * nadie. Solo permite al administrador invitar direcciones de ese dominio sin
   * confirmación extra; nadie entra sin invitación (auth solo consulta `Domain`
   * en el alta, nunca en el login). El riesgo real de un dominio compartido es
   * que un correo mal tecleado invite a un empleado de otra notaría. El texto
   * anterior ("cualquier persona con una dirección podrá entrar en tu
   * organización") era falso y alarmó, con razón, a un notario.
   */
  authorizeDomainShared?: boolean;
  /**
   * Si la app puede autorizar el dominio desde aquí (tiene endpoint de
   * dominios). Sin esto solo se ofrece invitar a esta dirección, que no
   * necesita nada más que el propio alta. Antes, sin endpoint no se ofrecía
   * NINGUNA de las dos salidas y el mensaje del servidor prometía ambas: el
   * notario veía el aviso, pulsaba otra vez y "no hacía nada" (Ciudad Rodrigo,
   * 17 intentos seguidos desde Consultor).
   */
  canAuthorizeDomain?: boolean;
  /**
   * Whether to expose the "create with initial password" mode toggle.
   * Default: true. When false, only the email-invite mode is shown
   * (matches pre-1.45.2 behaviour).
   */
  allowInitialPassword?: boolean;
  /**
   * Rol que sale ya elegido en el selector (y al que vuelve al limpiar el
   * formulario). Debe ser uno de `roles`; si no, se ignora. Peticiones › Mi
   * gestoría lo usa para que «Solicita» (USUARIO_EXTERNO) sea la opción por
   * defecto (17-dic).
   */
  defaultRole?: string;
}

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { value: "CAST", label: "Castellano" },
  { value: "CAT", label: "Catalán" },
  { value: "VAL", label: "Valenciano" },
  { value: "GAL", label: "Gallego" },
  { value: "EUS", label: "Euskera" },
];

type Mode = "email" | "with_password";

const PASSWORD_MIN = 8;

export function InviteUserDialog({
  open,
  onOpenChange,
  onSubmit,
  error,
  authorizeDomainOffer,
  authorizeDomainShared = false,
  canAuthorizeDomain = false,
  roles,
  roleHint,
  apps,
  languages,
  defaultLanguage = "CAST",
  emailPlaceholder = "usuario@ejemplo.com",
  submitting = false,
  allowInitialPassword = true,
  defaultRole,
}: InviteUserDialogProps) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const rolInicial = defaultRole && roles?.some((r) => r.value === defaultRole) ? defaultRole : "";
  const [appRole, setAppRole] = useState(rolInicial);
  // #1047 — slug → rol elegido de las apps marcadas.
  const [appsElegidas, setAppsElegidas] = useState<Record<string, string>>({});
  const [language, setLanguage] = useState(defaultLanguage);
  const [authorizeDomain, setAuthorizeDomain] = useState(false);
  // #727 — Alternativa a autorizar el dominio entero: invitar solo esta persona.
  const [soloEstaDireccion, setSoloEstaDireccion] = useState(false);
  const [mode, setMode] = useState<Mode>("email");
  const [initialPassword, setInitialPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const resetForm = useCallback(() => {
    setEmail("");
    setDisplayName("");
    setPhoneNumber("");
    setAppRole(rolInicial);
    setAppsElegidas({});
    setLanguage(defaultLanguage);
    setMode("email");
    setInitialPassword("");
    setShowPassword(false);
    setAuthorizeDomain(false);
    setSoloEstaDireccion(false);
  }, [defaultLanguage, rolInicial]);

  const passwordTooShort =
    mode === "with_password" && initialPassword.length > 0 && initialPassword.length < PASSWORD_MIN;

  const canSubmit =
    email.length > 0 &&
    displayName.length > 0 &&
    (!roles || appRole.length > 0) &&
    (mode !== "with_password" || initialPassword.length >= PASSWORD_MIN) &&
    !submitting;

  async function handleSubmit() {
    const data: InviteFormData = {
      email,
      displayName,
      ...(authorizeDomainOffer && canAuthorizeDomain && authorizeDomain ? { authorizeDomain: true } : {}),
      // #727 — Invitar solo esta dirección, sin tocar los dominios de la
      // organización. Es lo razonable cuando el dominio es compartido: bendecir
      // `gmail.com` entero para dar de alta a una persona es desproporcionado.
      ...(soloEstaDireccion ? { confirmaFueraDeDominio: true } : {}),
      ...(phoneNumber ? { phoneNumber } : {}),
      ...(roles && appRole ? { appRole } : {}),
      ...(apps
        ? { apps: Object.entries(appsElegidas).map(([slug, appRoleKey]) => ({ slug, appRoleKey })) }
        : {}),
      ...(languages ? { language } : {}),
      ...(mode === "with_password" ? { initialPassword } : {}),
    };

    // Sólo se limpia si fue bien: tras un fallo, borrar lo tecleado obliga a
    // reescribirlo todo y refuerza la impresión de que el alta se hizo.
    const res = await onSubmit(data);
    if (!res || res.ok !== false) resetForm();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) resetForm();
    onOpenChange(nextOpen);
  }

  const submitLabel = (() => {
    if (submitting) {
      return mode === "with_password"
        ? t("ui.usersAdmin.btnCreatingUser")
        : t("ui.inviteUser.inviting");
    }
    return mode === "with_password"
      ? t("ui.usersAdmin.btnCreateUser")
      : t("ui.inviteUser.btnInvite");
  })();

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/*
       * Es un formulario de captura de datos: un click fuera del modal (o un
       * Escape accidental) NO debe cerrarlo y borrar lo tecleado — se perdía el
       * email/nombre/contraseña a medio escribir (incidencia Notaría Oñate #1).
       * Sólo se cierra con Cancelar, la X o un alta correcta. Prevenir el cierre
       * externo además evita el clásico problema de Radix por el que elegir una
       * opción del <Select> (rol/idioma), que se pinta en un portal, contase como
       * "interacción fuera" y cerrase el diálogo.
       */}
      <DialogContent
        className="sm:max-w-[480px]"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("ui.inviteUser.title")}</DialogTitle>
          <DialogDescription>{t("ui.inviteUser.description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {allowInitialPassword && (
            <div className="space-y-2">
              <Label>{t("ui.usersAdmin.inviteModeLabel")}</Label>
              <div className="flex flex-col sm:flex-row gap-2 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="invite-mode"
                    value="email"
                    checked={mode === "email"}
                    onChange={() => setMode("email")}
                    disabled={submitting}
                  />
                  {t("ui.usersAdmin.inviteModeEmail")}
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="invite-mode"
                    value="with_password"
                    checked={mode === "with_password"}
                    onChange={() => setMode("with_password")}
                    disabled={submitting}
                  />
                  {t("ui.usersAdmin.inviteModePassword")}
                </label>
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="invite-email">{t("ui.login.email")}</Label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={emailPlaceholder}
            />
          </div>

          <div>
            <Label htmlFor="invite-displayName">{t("ui.inviteUser.fullName")}</Label>
            <Input
              id="invite-displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t("ui.inviteUser.fullNamePlaceholder")}
            />
          </div>

          <div>
            <Label htmlFor="invite-phone">{t("ui.inviteUser.phone")}</Label>
            <Input
              id="invite-phone"
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+34 600 000 000"
            />
          </div>

          {roles && roles.length > 0 && (
            <div>
              <Label htmlFor="invite-role">{t("ui.inviteUser.role")}</Label>
              <Select value={appRole} onValueChange={setAppRole}>
                <SelectTrigger>
                  <SelectValue placeholder={t("ui.inviteUser.selectRole")} />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {roleHint && (
                <p className="text-xs text-muted-foreground mt-1">{roleHint}</p>
              )}
            </div>
          )}

          {apps && apps.length > 0 && (
            <div>
              <Label>{t("ui.inviteUser.apps")}</Label>
              <p className="text-xs text-muted-foreground mb-1.5">{t("ui.inviteUser.appsHint")}</p>
              <div className="space-y-1.5" data-testid="invite-apps">
                {apps.map((a) => {
                  const marcada = a.slug in appsElegidas;
                  const porDefecto = (a.roles.find((r) => r.isDefault) ?? a.roles[0])?.key ?? "";
                  return (
                    <div key={a.slug} className="flex items-center gap-2">
                      <label className="flex flex-1 items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={marcada}
                          disabled={a.roles.length === 0}
                          onChange={(e) =>
                            setAppsElegidas((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[a.slug] = porDefecto;
                              else delete next[a.slug];
                              return next;
                            })
                          }
                          className="h-4 w-4 rounded border-input"
                        />
                        {a.name}
                      </label>
                      {marcada && (
                        <Select
                          value={appsElegidas[a.slug]}
                          onValueChange={(v) => setAppsElegidas((prev) => ({ ...prev, [a.slug]: v }))}
                        >
                          <SelectTrigger className="h-8 w-48 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {a.roles.map((r) => (
                              <SelectItem key={r.key} value={r.key} className="text-xs">
                                {r.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {languages && (
            <div>
              <Label htmlFor="invite-language">{t("ui.userAccount.fieldLanguage")}</Label>
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(languages.length > 0 ? languages : DEFAULT_LANGUAGES).map((l) => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {mode === "with_password" && (
            <div>
              <Label htmlFor="invite-password">{t("ui.usersAdmin.invitePassword")}</Label>
              <div className="relative">
                <Input
                  id="invite-password"
                  type={showPassword ? "text" : "password"}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  placeholder={t("ui.usersAdmin.invitePasswordPlaceholder")}
                  className="pr-10"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={
                    showPassword
                      ? t("ui.usersAdmin.btnHidePassword")
                      : t("ui.usersAdmin.btnShowPassword")
                  }
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("ui.usersAdmin.invitePasswordHint")}
              </p>
              {passwordTooShort && (
                <p className="text-xs text-destructive mt-1">
                  {t("ui.usersAdmin.invitePasswordTooShort")}
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            <p className="whitespace-pre-wrap">{error}</p>
            {authorizeDomainOffer && (
              <div className="mt-2 space-y-2">
                {/* Invitar solo a esta dirección se ofrece SIEMPRE: no depende de
                    ningún endpoint, solo del acuse `confirmaFueraDeDominio` que
                    auth ya entiende. Es la salida que cabe en cualquier app. */}
                <label className="flex items-start gap-2 text-xs font-medium text-red-900">
                  <input
                    type="checkbox"
                    checked={soloEstaDireccion}
                    onChange={(e) => {
                      setSoloEstaDireccion(e.target.checked);
                      if (e.target.checked) setAuthorizeDomain(false);
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-red-300"
                  />
                  <span>
                    {authorizeDomainShared
                      ? t("ui.inviteUser.soloEstaDireccion")
                      : t("ui.inviteUser.soloEstaDireccionSinDominio")}
                  </span>
                </label>

                {/* Autorizar el dominio entero solo donde la app puede hacerlo
                    (Config). Para un dominio compartido hay que decir qué implica
                    ANTES de que lo marquen, no después (#727). */}
                {canAuthorizeDomain && (
                  <label className="flex items-start gap-2 text-xs font-medium text-red-900">
                    <input
                      type="checkbox"
                      checked={authorizeDomain}
                      onChange={(e) => {
                        setAuthorizeDomain(e.target.checked);
                        if (e.target.checked) setSoloEstaDireccion(false);
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-red-300"
                    />
                    <span>
                      {t("ui.inviteUser.autorizarDominio", { dominio: authorizeDomainOffer })}
                      {authorizeDomainShared && (
                        <span className="mt-0.5 block font-normal text-red-800">
                          {t("ui.inviteUser.dominioCompartidoAviso", { dominio: authorizeDomainOffer })}
                        </span>
                      )}
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={submitting}
          >
            {t("ui.incidentThread.btnCancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
