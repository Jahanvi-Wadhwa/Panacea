import { Container } from '@/components/ui/container'

export function FinalCta() {
  return (
    <section
      id="get-started"
      aria-labelledby="cta-title"
      className="pb-16 md:pb-20"
    >
      <Container>
        <div className="relative isolate overflow-hidden rounded-lg bg-foreground text-background">
          {/* Decorative capsule illustration */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-[36%] overflow-hidden"
          >
            {/* Soft, translucent circle behind the capsule */}
            <div className="absolute left-1/2 top-1/2 size-[106px] -translate-x-[65%] -translate-y-[35%] rounded-full bg-[#a8b59a]/15 sm:size-[118px]" />

            {/* Single thin outline, offset behind the capsule */}
            <div className="absolute left-1/2 top-1/2 size-[104px] -translate-x-[20%] -translate-y-[80%] rounded-full border border-[#d9dfc9]/35 sm:size-[116px]" />

            {/* Small, slim diagonal capsule */}
            <div className="absolute left-1/2 top-1/2 h-[30px] w-[76px] -translate-x-1/2 -translate-y-1/2 rotate-[-48deg] overflow-hidden rounded-full border border-[#e8dfc8]/70 shadow-sm sm:h-[34px] sm:w-[88px]">
              {/* Cream half */}
              <div className="absolute inset-y-0 left-0 w-1/2 bg-[#e8dfc8]" />

              {/* Sage-green half */}
              <div className="absolute inset-y-0 right-0 w-1/2 bg-[#a8b59a]" />

              {/* Centre seam */}
              <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#34372f]/60" />

              {/* Subtle highlight */}
              <div className="absolute left-3 right-3 top-[5px] h-px bg-white/60" />
            </div>

            {/* Small accent dots */}
            <div className="absolute left-[23%] top-[34%] size-[7px] rounded-full bg-[#a8b59a]/80" />

            <div className="absolute bottom-[29%] right-[18%] size-[7px] rounded-full bg-[#e8dfc8]/90" />
          </div>

          {/* Text content */}
          <div className="relative z-10 max-w-2xl px-7 py-9 sm:px-10 sm:py-11 lg:px-14 lg:py-12">
            <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-[#c4cfb7]">
              A calmer daily routine
            </p>

            <h2
              id="cta-title"
              className="max-w-lg font-serif text-3xl leading-[1.15] text-balance sm:text-4xl"
            >
              Take control of your medication routine.
            </h2>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-background/70 sm:text-base">
              Bring your medicines, schedules, and information together in one
              calm, organized place.
            </p>
          </div>
        </div>
      </Container>
    </section>
  )
}