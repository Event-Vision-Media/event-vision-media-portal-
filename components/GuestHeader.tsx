import Link from "next/link";
import { logoutAction } from "@/app/actions/auth";
import { BrandMark, BrandName } from "@/components/BrandMark";

export function GuestHeader({ bookingCode, net = false }: { bookingCode: string; /** Firmen ab 2027: Preise zum Dazubuchen sind netto */ net?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-anthracite-100/80 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/dashboard" className="flex items-center gap-3 leading-tight">
          <BrandMark size={44} />
          <span className="flex flex-col">
            <span className="font-serif text-lg font-semibold text-anthracite-800">
              <BrandName />
            </span>
            <span className="text-xs tracking-wide text-anthracite-400">
              Buchung {bookingCode}
            </span>
          </span>
        </Link>
        <form action={logoutAction}>
          <button
            type="submit"
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-anthracite-500 transition hover:bg-anthracite-50 hover:text-anthracite-800"
          >
            Abmelden
          </button>
        </form>
      </div>
      {net && <p className="border-t border-anthracite-100 bg-sand-50 px-4 py-1.5 text-center text-xs text-anthracite-500">Preise für Extras und Upgrades: netto, zzgl. 19 % MwSt.</p>}
    </header>
  );
}
