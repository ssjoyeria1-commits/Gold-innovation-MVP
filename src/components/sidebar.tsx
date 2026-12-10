"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { NAV } from "./nav-items";

function matches(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

/** La entrada más específica gana: en /mayoristas/ventas se marca «Ventas», no «Cartera». */
function activeHref(pathname: string) {
  const hrefs = NAV.flatMap((g) => g.items.map((i) => i.href)).filter((h) => matches(pathname, h));
  return hrefs.sort((a, b) => b.length - a.length)[0];
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3 px-2 text-decoration-none">
      <Image src="/logo-gold-innovation.png" alt="" width={48} height={48} className="rounded-md" priority />
      <span className="flex flex-col">
        <span className="font-display text-[22px] leading-tight font-semibold text-oro-claro">Gold Innovation</span>
        <span className="text-xs text-texto-lateral">Panel administrativo</span>
      </span>
    </Link>
  );
}

function NavList() {
  return (
    <Suspense fallback={<NavItems pathname="" />}>
      <ActiveNavList />
    </Suspense>
  );
}

function ActiveNavList() {
  const pathname = usePathname();
  const ref = useRef<HTMLSpanElement>(null);
  // En móvil, cierra el menú desplegable después de navegar.
  useEffect(() => {
    ref.current?.closest("details")?.removeAttribute("open");
  }, [pathname]);
  return (
    <>
      <span ref={ref} hidden />
      <NavItems pathname={pathname} />
    </>
  );
}

function NavItems({ pathname }: { pathname: string }) {
  const current = activeHref(pathname);
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((group, gi) => (
        <li key={gi} className={gi > 0 ? "mt-3" : ""}>
          {group.label && <p className="px-3 pb-1 text-xs text-[#8a8378]">{group.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-md px-3 transition-colors ${
                      active ? "bg-marca-2 font-medium text-oro-claro" : "text-texto-lateral hover:bg-marca-2 hover:text-oro-claro"
                    }`}
                  >
                    <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${active ? "bg-oro" : "bg-transparent"}`} />
                    <span className="flex-1">{item.label}</span>
                    {item.phase && <span className="text-[11px] text-[#8a8378]">Fase {item.phase}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function Sidebar() {
  return (
    <>
      {/* Escritorio y tablet horizontal */}
      <nav aria-label="Navegación principal" className="hidden w-64 shrink-0 flex-col gap-6 bg-marca px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <Brand />
        <div className="border-t border-[#2a2620]" />
        <NavList />
      </nav>
      {/* Móvil y tablet vertical */}
      <header className="sticky top-0 z-20 bg-marca px-4 py-3 lg:hidden">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <Brand />
            <span className="flex min-h-11 items-center rounded-md border border-[#3a342b] px-3 text-sm text-oro-claro">
              <span className="group-open:hidden">Menú</span>
              <span className="hidden group-open:inline">Cerrar</span>
            </span>
          </summary>
          <nav aria-label="Navegación principal" className="pt-4 pb-2">
            <NavList />
          </nav>
        </details>
      </header>
    </>
  );
}
