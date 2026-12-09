import { EmptyState, LinkButton, PageHeader, Panel } from "./ui";

export function ComingSoon({ title, phase, children }: { title: string; phase: number; children: React.ReactNode }) {
  return (
    <>
      <PageHeader title={title} subtitle={`Se construye en la Fase ${phase}.`} />
      <Panel>
        <EmptyState title="Todavía no disponible" action={<LinkButton href="/" variant="secondary">Volver al inicio</LinkButton>}>
          {children}
        </EmptyState>
      </Panel>
    </>
  );
}
