"use client";

import { Copy, Download, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";

/** Codes de secours affichés une seule fois : copie et téléchargement en .txt. */
export function RecoveryCodesPanel({
  codes,
  buttonClassName,
  children,
}: {
  codes: string[];
  buttonClassName: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const text = codes.join("\n") + "\n";

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Codes de secours</h2>
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          Sans votre t&eacute;l&eacute;phone, chaque code permet une connexion, une seule fois. Gardez-les dans un
          endroit s&ucirc;r, hors de ce t&eacute;l&eacute;phone.
        </p>
      </div>
      <p className="flex items-start gap-2 rounded-[var(--radius-rounded)] border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
        <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        Ces codes ne seront plus affich&eacute;s.
      </p>
      <ol className="grid grid-cols-1 gap-2 rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] p-3 font-mono text-base tracking-wider sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="text-center">{code}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`gap-2 ${buttonClassName}`}
          onClick={() => {
            navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false));
          }}
        >
          <Copy size={16} aria-hidden="true" />
          Copier
        </button>
        <button
          type="button"
          className={`gap-2 ${buttonClassName}`}
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "mytablino-codes-de-secours.txt";
            link.click();
            // Révocation différée : certains navigateurs lisent l'URL après le clic.
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download size={16} aria-hidden="true" />
          T&eacute;l&eacute;charger
        </button>
      </div>
      {copied === true ? <p role="status" className="text-sm font-medium text-green-800">Codes copi&eacute;s.</p> : null}
      {copied === false ? (
        <p role="alert" className="text-sm font-medium text-red-700">Copie impossible. T&eacute;l&eacute;chargez les codes.</p>
      ) : null}
      {children}
    </div>
  );
}
