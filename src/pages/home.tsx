import { Link } from "react-router"
import { listMyEvents } from "@/lib/my-events"

export function HomePage() {
  const myEvents = listMyEvents()

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <div className="min-h-svh wash">
        <div className="hero-in mx-auto flex w-full max-w-200 flex-col px-6 pt-16 pb-16">
          <p className="text-[15px] font-medium">Secret Claus</p>

          <div className="mt-8 flex items-end gap-3 sm:gap-6">
            <h1 className="min-w-0 max-w-[12ch] font-heading text-display-sm text-balance sm:text-[3rem] sm:leading-[1.08] sm:tracking-[-0.03em] lg:text-display">
              El sorteo se queda en secreto.
            </h1>
            <img
              src="/elf-256.png"
              alt=""
              width={256}
              height={256}
              className="w-20 shrink-0 select-none sm:w-32 lg:w-40"
            />
          </div>
          <p className="mt-5 max-w-152 text-prose text-muted-foreground">
            Cada persona recibe un enlace por correo. Ahí escribe lo que quiere
            y, después del sorteo, ve solo a quién le regala.
          </p>
          <Link
            to="/nuevo"
            className="mt-8 inline-flex h-12 w-fit items-center rounded-full bg-coral px-5 text-[15.5px] font-[450] text-coral-foreground shadow-[inset_0_0_0_1.5px_var(--coral-edge)] transition-[transform,background-color] duration-150 hover:bg-coral-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            Crear evento
          </Link>

          {myEvents.length > 0 ? (
            <section className="mt-16">
              <h2 className="font-heading text-heading">Mis eventos</h2>
              <ul className="mt-4 border-t border-hairline">
                {myEvents.map((event) => (
                  <li key={event.eventId} className="border-b border-hairline">
                    <Link
                      to={`/admin/${event.eventId}`}
                      className="block rounded-sm py-3 text-[17px] font-[450] hover:text-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {event.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section className="mt-16">
              <p className="text-prose text-muted-foreground">
                No tienes ningún evento. Crea uno para empezar.
              </p>
            </section>
          )}
        </div>
      </div>

      <section className="relative overflow-hidden bg-band text-band-foreground">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(55%_75%_at_100%_100%,rgba(139,92,246,0.35),transparent)]"
        />
        <div className="relative mx-auto w-full max-w-200 px-6 py-16">
          <p className="max-w-88 font-heading text-[1.75rem] leading-[1.3] font-medium tracking-[-0.02em] sm:text-heading">
            Primero invitas al grupo. Cada quien escribe lo que quiere. Cuando
            estás listo, sorteas.
          </p>
        </div>
      </section>
    </div>
  )
}
