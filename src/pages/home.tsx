import { Link } from "react-router"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { listMyEvents } from "@/lib/my-events"

export function HomePage() {
  const myEvents = listMyEvents()

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-10 text-center">
        <h1 className="font-heading text-3xl font-medium">Amigo Secreto</h1>
        <p className="text-muted-foreground">
          Organiza el sorteo de tu familia, amigos o trabajo. Cada persona recibe por correo su
          enlace privado y solo ve a quién le regala.
        </p>
      </header>

      <Link to="/nuevo" className={buttonVariants({ size: "lg", className: "self-center" })}>
        Crear evento
      </Link>

      {myEvents.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Mis eventos</CardTitle>
            <CardDescription>Eventos que administras desde este navegador.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {myEvents.map((e) => (
              <Link
                key={e.eventId}
                to={`/admin/${e.eventId}`}
                className={buttonVariants({ variant: "ghost", className: "justify-start" })}
              >
                <span className="truncate">{e.name}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </main>
  )
}
