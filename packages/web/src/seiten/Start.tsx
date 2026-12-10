import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { api } from "../api.js";
import { Einrichten } from "./Einrichten.js";

/** Unternehmenswahl; mit genau einem Unternehmen direkt ins Journal */
export function Start() {
  const navigate = useNavigate();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  // nach der Registrierung: zuerst Rechtsform und Kontenplan wählen (F11)
  const neu = unternehmen.data?.find((x) => x.eingerichtet === false);
  const einziges = !neu && unternehmen.data?.length === 1 ? unternehmen.data[0] : undefined;
  useEffect(() => {
    if (einziges) void navigate({ to: "/u/$u/journal", params: { u: einziges.id }, replace: true });
  }, [einziges, navigate]);

  if (unternehmen.isPending) return <p className="hinweis">Laden …</p>;
  if (unternehmen.isError) return <p className="fehler">{unternehmen.error.message}</p>;
  if (neu) return <Einrichten unternehmen={neu} />;
  if (unternehmen.data.length === 0) return <p className="hinweis">Du hast noch für kein Unternehmen eine Rolle.</p>;
  return (
    <>
      <h1>Unternehmen wählen</h1>
      <ul className="liste">
        {unternehmen.data.map((x) => (
          <li key={x.id}>
            <Link to="/u/$u/journal" params={{ u: x.id }}>
              {x.name}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
