"use client";

import Image from "next/image";
import { startTransition, useActionState, useCallback, useState } from "react";
import { inputClass, labelClass, errorClass, primaryButtonClass } from "@/components/auth-ui";
import { checkPayoutPhoneForOperator } from "@/lib/partnership-validation.mjs";
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES } from "@/lib/phone-countries";
import { validateBurkinaPhone } from "@/lib/phone-validation.mjs";
import { PayoutPhoneVerification } from "./payout-phone-verification";
import {
  completePartnershipAction,
  type PartnershipActionState,
} from "./actions";
import { PendingLabel } from "@/components/pending-label";

// Opérateurs au choix (accord du 05/12), avec leur logo servi depuis public/payout-operators.
const OPERATOR_CHOICES = [
  { value: "Orange Money", logo: "/payout-operators/orange-money.svg" },
  { value: "Moov Money", logo: "/payout-operators/moov-money.png" },
  { value: "Wave", logo: "/payout-operators/wave.png" },
] as const;

const initialState: PartnershipActionState = {
  status: "idle",
  message: null,
};

export function PartnershipForm({ addressReady }: { addressReady: boolean }) {
  const [state, formAction, pending] = useActionState(completePartnershipAction, initialState);
  const [operator, setOperator] = useState("");
  const [holderName, setHolderName] = useState("");
  const [phone, setPhone] = useState("");
  const [accepted, setAccepted] = useState(false);
  // Attestations de l'établissement (accord du 05/12).
  const [authorsConsent, setAuthorsConsent] = useState(false);
  const [contentResponsibility, setContentResponsibility] = useState(false);
  const [addressesConfirmed, setAddressesConfirmed] = useState(false);
  // Numéro vérifié par WhatsApp (accord du 03/12) : vaut seulement pour le numéro saisi.
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);
  const phoneCheck = validateBurkinaPhone(phone);
  const normalizedPhone = phoneCheck.ok && phoneCheck.phone ? phoneCheck.phone : null;
  // Numéro contrôlé selon l'opérateur choisi (accord du 05/12) : sinon, pas de vérification possible.
  const operatorPhoneError = operator !== "" && normalizedPhone !== null
    ? checkPayoutPhoneForOperator(operator, normalizedPhone)
    : null;
  const payablePhone = operator !== "" && operatorPhoneError === null ? normalizedPhone : null;
  const phoneVerified = payablePhone !== null && verifiedPhone === payablePhone;
  const handleVerified = useCallback((value: string) => setVerifiedPhone(value), []);

  const isSubmitDisabled =
    pending ||
    !addressReady ||
    !addressesConfirmed ||
    operator === "" ||
    holderName.trim().length < 2 ||
    !phone.trim() ||
    !phoneVerified ||
    !accepted ||
    !authorsConsent ||
    !contentResponsibility;

  return (
    <form
      onSubmit={(event) => {
        // Envoi sans l'attribut action : React 19 ne réinitialise pas le
        // formulaire, l'opérateur choisi reste après une erreur.
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className="space-y-5"
    >
      {state.message && (
        <div role="alert" className={errorClass}>
          {state.message}
        </div>
      )}

      <div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            id="confirmAddresses"
            name="confirmAddresses"
            type="checkbox"
            required
            checked={addressesConfirmed}
            disabled={!addressReady}
            onChange={(event) => setAddressesConfirmed(event.target.checked)}
            className="mt-1 h-4 w-4 rounded border-[color:var(--color-input-border)] text-[color:var(--color-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-ring)]"
          />
          <span className="text-sm text-[color:var(--color-foreground)]">
            J’ai vérifié le récapitulatif : ces adresses sont définitives.
          </span>
        </label>
        {state.errors?.confirmAddresses && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.confirmAddresses}</p>
        )}
      </div>

      <fieldset>
        <legend className={labelClass}>Opérateur Mobile Money</legend>
        <div className="grid grid-cols-3 gap-3">
          {OPERATOR_CHOICES.map((choice) => {
            const selected = operator === choice.value;
            return (
              <label
                key={choice.value}
                className={
                  "flex cursor-pointer flex-col items-center gap-2 rounded-[var(--radius-rounded)] border-2 bg-white px-2 py-3 text-center transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[color:var(--color-ring)] "
                  + (selected
                    ? "border-[color:var(--color-primary)] shadow-[var(--shadow-subtle)]"
                    : "border-[color:var(--color-border)] hover:border-[color:var(--color-input-border)]")
                }
              >
                <input
                  type="radio"
                  name="operator"
                  value={choice.value}
                  required
                  checked={selected}
                  onChange={() => setOperator(choice.value)}
                  className="sr-only"
                />
                <Image
                  src={choice.logo}
                  alt=""
                  width={120}
                  height={48}
                  unoptimized
                  className="h-12 w-auto max-w-full object-contain"
                />
                <span className="text-sm font-semibold text-[color:var(--color-foreground)]">{choice.value}</span>
              </label>
            );
          })}
        </div>
        {state.errors?.operator && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.operator}</p>
        )}
      </fieldset>

      <div>
        <label htmlFor="holderName" className={labelClass}>
          Nom et prénom(s) du titulaire du compte
        </label>
        <input
          id="holderName"
          name="holderName"
          type="text"
          required
          minLength={2}
          maxLength={100}
          value={holderName}
          onChange={(e) => setHolderName(e.target.value)}
          placeholder="Ex. Nom Prénom ou Trésorerie"
          className={inputClass}
        />
        {state.errors?.holderName && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.holderName}</p>
        )}
      </div>

      <div>
        <label htmlFor="phone" className={labelClass}>
          Numéro de téléphone Mobile Money
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="sm:w-52">
            <label htmlFor="phoneCountry" className="sr-only">
              Pays
            </label>
            <select
              id="phoneCountry"
              name="phoneCountry"
              disabled
              value={DEFAULT_PHONE_COUNTRY.code}
              className={`${inputClass} cursor-not-allowed`}
            >
              {PHONE_COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.nom} ({country.indicatif})
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <input
              id="phone"
              name="phone"
              type="tel"
              required
              placeholder="Ex. 70 00 00 00"
              autoComplete="tel-national"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        {operator === "" && normalizedPhone !== null ? (
          <p className="mt-1 text-sm text-[color:var(--color-muted-foreground)]" role="status">
            Choisissez d’abord l’opérateur Mobile Money.
          </p>
        ) : operatorPhoneError !== null ? (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]" role="alert">
            {operatorPhoneError}
          </p>
        ) : null}
        {state.errors?.phone && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.phone}</p>
        )}
        <PayoutPhoneVerification
          key={payablePhone ?? "aucun"}
          phone={phone}
          normalizedPhone={payablePhone}
          onVerified={handleVerified}
        />
      </div>

      <div className="pt-2">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            id="acceptContract"
            name="acceptContract"
            type="checkbox"
            required
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-[color:var(--color-input-border)] text-[color:var(--color-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-ring)]"
          />
          <span className="text-sm text-[color:var(--color-foreground)]">
            J’accepte les conditions de publication et la part qui revient à l’établissement.
          </span>
        </label>
        {state.errors?.acceptContract && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.acceptContract}</p>
        )}
      </div>

      <div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            id="certifyAuthorsConsent"
            name="certifyAuthorsConsent"
            type="checkbox"
            required
            checked={authorsConsent}
            onChange={(e) => setAuthorsConsent(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-[color:var(--color-input-border)] text-[color:var(--color-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-ring)]"
          />
          <span className="text-sm text-[color:var(--color-foreground)]">
            Je certifie que l’établissement a obtenu l’autorisation des auteurs pour publier ces archives.
          </span>
        </label>
        {state.errors?.certifyAuthorsConsent && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.certifyAuthorsConsent}</p>
        )}
      </div>

      <div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            id="acceptContentResponsibility"
            name="acceptContentResponsibility"
            type="checkbox"
            required
            checked={contentResponsibility}
            onChange={(e) => setContentResponsibility(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-[color:var(--color-input-border)] text-[color:var(--color-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-ring)]"
          />
          <span className="text-sm text-[color:var(--color-foreground)]">
            Je comprends que l’établissement est seul responsable du contenu publié.
          </span>
        </label>
        {state.errors?.acceptContentResponsibility && (
          <p className="mt-1 text-xs font-medium text-[color:var(--color-destructive-text)]">{state.errors.acceptContentResponsibility}</p>
        )}
      </div>

      <div className="pt-4">
        <button
          aria-busy={pending}
          type="submit"
          disabled={isSubmitDisabled}
          className={primaryButtonClass}
        >
          <PendingLabel pending={pending} pendingText={"Validation en cours…"}>{"Valider et ouvrir l’espace"}</PendingLabel>
        </button>
      </div>
    </form>
  );
}
