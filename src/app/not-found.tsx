import { EmptyState, LinkButton, Panel } from "@/components/ui";

export default function NotFound() {
  return (
    <Panel>
      <EmptyState title="No encontramos esta página" action={<LinkButton href="/">Volver al inicio</LinkButton>}>
        Puede que el enlace esté mal escrito o que el registro ya no exista.
      </EmptyState>
    </Panel>
  );
}
