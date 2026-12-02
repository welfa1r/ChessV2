"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");

  async function create() {
    setBusy(true);
    const res = await fetch("/api/rooms", { method: "POST" });
    const { id } = await res.json();
    router.push(`/room/${id}`);
  }

  return (
    <main className="home">
      <h1>Chess 2</h1>
      <p className="sub">Ajedrez para 4 jugadores en línea. Crea una sala y comparte el enlace con tus amigos.</p>
      <button className="primary" onClick={create} disabled={busy}>
        {busy ? "Creando…" : "Crear sala"}
      </button>
      <form
        className="join"
        onSubmit={(e) => {
          e.preventDefault();
          const id = code.trim().split("/").pop();
          if (id) router.push(`/room/${id}`);
        }}
      >
        <input placeholder="Código o enlace de una sala" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="submit">Entrar</button>
      </form>
      <section className="rules">
        <h2>Reglas rápidas</h2>
        <ul>
          <li>Tablero en cruz de 14×14. Juegan Rojo, Azul, Amarillo y Verde, en ese orden.</li>
          <li>Las piezas se mueven como en el ajedrez normal. Al llegar al centro del tablero, los peones coronan: eliges dama, torre, alfil o caballo.</li>
          <li>Si te dan jaque mate o te quedas sin jugadas, quedas eliminado y tus piezas desaparecen.</li>
          <li>Si te capturan el rey (por un jaque que no pudiste parar a tiempo), también quedas eliminado.</li>
          <li>Gana el último jugador que quede en pie.</li>
        </ul>
      </section>
    </main>
  );
}
