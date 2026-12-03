import { Link } from "react-router"
import { cn } from "cn"

export function PageFrame({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <main
        className={cn(
          "mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 pt-6 pb-16 xl:max-w-3xl",
          className
        )}
      >
        <Link
          to="/"
          className="w-fit rounded-md text-[15px] font-medium text-foreground hover:text-primary focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          Secret Claus
        </Link>
        <div className="flex flex-col gap-6">{children}</div>
      </main>
    </div>
  )
}
