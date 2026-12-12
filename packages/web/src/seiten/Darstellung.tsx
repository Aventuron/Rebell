import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { api, type Profil } from "../api.js";
import { anwenden, gezeigt, STANDARD, type Darstellung } from "../darstellung.js";

/**
 * Ansicht und Dichte der angemeldeten Person (Sprint 8). Die Wahl steht im Profil; sie wirkt sofort und wird im
 * Hintergrund gespeichert. Scheitert das Speichern, gilt wieder, was im Profil steht.
 */
export function useDarstellung() {
  const qc = useQueryClient();
  const profil = useQuery({ queryKey: ["profil"], queryFn: api.profil });
  const darstellung: Darstellung = profil.data ? { ansicht: profil.data.ansicht, dichte: profil.data.dichte } : STANDARD;
  useEffect(() => {
    if (profil.data) anwenden({ ansicht: profil.data.ansicht, dichte: profil.data.dichte });
  }, [profil.data]);
  const speichern = useMutation({
    mutationFn: (d: Partial<Darstellung>) => api.profilAendern(d),
    onMutate: (d) => {
      const vorher = qc.getQueryData<Profil>(["profil"]);
      if (vorher) qc.setQueryData<Profil>(["profil"], { ...vorher, ...d });
      return { vorher };
    },
    onError: (_fehler, _d, kontext) => {
      if (kontext?.vorher) qc.setQueryData(["profil"], kontext.vorher);
    },
    onSuccess: (neu) => qc.setQueryData(["profil"], neu),
  });
  return { darstellung, waehlen: (d: Partial<Darstellung>) => speichern.mutate(d), fehler: speichern.isError };
}

/**
 * Kurzbefehle der Ansicht Retro: eine Leiste unten, mit der Maus und mit Funktionstasten bedienbar.
 * F5, F6, F7 und F10 bleiben frei, weil Browser sie selbst belegen. In der Ansicht Hell ist die Leiste ausgeblendet
 * und die Tasten tun nichts.
 */
export function Kurzbefehle({ u, inhaber }: { u: string; inhaber: boolean }) {
  const navigate = useNavigate();
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (gezeigt() !== "retro" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "F2") void navigate({ to: "/u/$u/buchung-erfassen", params: { u } });
      else if (e.key === "F4") void navigate({ to: "/u/$u/journal", params: { u } });
      else if (e.key === "F8") void navigate({ to: "/u/$u/berichte/$art", params: { u, art: "bilanz" } });
      else if (e.key === "F9" && inhaber) void navigate({ to: "/u/$u/kontenplan", params: { u } });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [navigate, u, inhaber]);
  return (
    <nav className="kurzbefehle" aria-label="Kurzbefehle">
      <Link to="/u/$u/buchung-erfassen" params={{ u }}>
        <kbd>F2</kbd>Buchen
      </Link>
      <Link to="/u/$u/journal" params={{ u }}>
        <kbd>F4</kbd>Journal
      </Link>
      <Link to="/u/$u/berichte/$art" params={{ u, art: "bilanz" }}>
        <kbd>F8</kbd>Bilanz
      </Link>
      {inhaber && (
        <Link to="/u/$u/kontenplan" params={{ u }}>
          <kbd>F9</kbd>Kontenplan
        </Link>
      )}
    </nav>
  );
}
