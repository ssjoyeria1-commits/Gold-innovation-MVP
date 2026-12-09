"use client";

import { btn, EmptyState, Panel } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Panel>
      <EmptyState title="Algo salió mal" action={<button className={btn.primary} onClick={reset}>Intentar de nuevo</button>}>
        No se pudo cargar esta pantalla. Los datos guardados no se perdieron.
      </EmptyState>
    </Panel>
  );
}
