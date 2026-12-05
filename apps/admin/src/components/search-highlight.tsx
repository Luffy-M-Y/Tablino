import { splitSearchHighlight } from "@tablino/db/search-catalog";

/** Texte d'un résultat de recherche, avec chaque occurrence de la requête surlignée en couleur. */
export function SearchHighlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitSearchHighlight(text, query).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-sm bg-orange-100 px-0.5 font-semibold text-orange-900">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
