import { Button } from "@/components/ui/button"

export function App() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex max-w-md flex-col gap-4 text-center">
        <h1 className="text-2xl font-medium">Amigo Secreto</h1>
        <p className="text-muted-foreground">
          Organiza el sorteo de tu familia, amigos o trabajo.
        </p>
        <Button>Crear evento</Button>
      </div>
    </div>
  )
}

export default App
