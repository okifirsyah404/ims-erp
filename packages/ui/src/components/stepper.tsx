"use client"

import {
  Children,
  createContext,
  useContext,
  type ComponentProps,
  type ComponentType,
} from "react"
import { cn } from "cn"

type TStepperOrientation = "horizontal" | "vertical"

type TStepperContextValue = {
  value: number
  total: number
  orientation: TStepperOrientation
  onValueChange?: (value: number) => void
}

type TStepperItemContextValue = {
  step: number
  state: "active" | "completed" | "inactive"
  disabled: boolean
}

const StepperContext = createContext<TStepperContextValue | null>(null)
const StepperItemContext = createContext<TStepperItemContextValue | null>(null)

function useStepperContext() {
  const context = useContext(StepperContext)
  if (!context) {
    throw new Error("Stepper components must be used inside <Stepper>.")
  }
  return context
}

function useStepperItemContext() {
  const context = useContext(StepperItemContext)
  if (!context) {
    throw new Error("Stepper item components must be used inside <StepperItem>.")
  }
  return context
}

/**
 * Ordered, accessible multi-step indicator used by create dialogs.
 *
 * @remarks
 * The active step is filled with a ring, a completed step is filled without
 * the ring and fills its connector, and a later step is muted. The trigger of
 * a completed step may jump back; a later step is reached only through the
 * dialog's `Next` button.
 */
function Stepper({
  value,
  onValueChange,
  orientation = "horizontal",
  className,
  children,
  ...props
}: Omit<ComponentProps<"ol">, "onChange" | "value"> & {
  value: number
  onValueChange?: (value: number) => void
  orientation?: TStepperOrientation
}) {
  return (
    <StepperContext.Provider
      value={{
        value,
        total: Children.count(children),
        orientation,
        onValueChange,
      }}
    >
      <ol
        data-slot="stepper"
        data-orientation={orientation}
        className={cn(
          orientation === "vertical"
            ? "flex flex-col gap-4"
            : "flex flex-col gap-4 sm:flex-row sm:items-start",
          className
        )}
        {...props}
      >
        {children}
      </ol>
    </StepperContext.Provider>
  )
}

function StepperItem({
  step,
  completed = false,
  disabled = false,
  className,
  children,
  ...props
}: ComponentProps<"li"> & {
  step: number
  completed?: boolean
  disabled?: boolean
}) {
  const { value, total, orientation } = useStepperContext()
  const isLast = step >= total - 1
  const state: TStepperItemContextValue["state"] =
    step === value ? "active" : completed || step < value ? "completed" : "inactive"

  return (
    <StepperItemContext.Provider value={{ step, state, disabled }}>
      <li
        data-slot="stepper-item"
        data-state={state}
        data-disabled={disabled ? "" : undefined}
        className={cn(
          "relative flex flex-1 items-start gap-3",
          orientation === "vertical"
            ? "flex-row"
            : "sm:flex-col sm:items-center sm:gap-2",
          className
        )}
        {...props}
      >
        {!isLast ? <StepperSeparator /> : null}
        {children}
      </li>
    </StepperItemContext.Provider>
  )
}

function StepperTrigger({ className, children, ...props }: ComponentProps<"button">) {
  const { state, step, disabled } = useStepperItemContext()
  const { orientation, onValueChange } = useStepperContext()

  return (
    <button
      type="button"
      data-slot="stepper-trigger"
      data-state={state}
      aria-current={state === "active" ? "step" : undefined}
      disabled={disabled || state === "inactive"}
      onClick={() => {
        if (state === "completed" && !disabled) {
          onValueChange?.(step)
        }
      }}
      className={cn(
        "relative z-10 flex min-w-0 flex-1 flex-row items-start gap-3 text-left outline-none",
        orientation === "vertical"
          ? "flex-row"
          : "sm:flex-col sm:items-center sm:gap-2 sm:text-center",
        "focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-default",
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

function StepperIndicator({
  icon: Icon,
  className,
  ...props
}: ComponentProps<"span"> & {
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
}) {
  const { state, step } = useStepperItemContext()

  return (
    <span
      data-slot="stepper-indicator"
      data-state={state}
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md border text-sm font-semibold transition-colors",
        state === "active" &&
          "border-primary bg-primary text-primary-foreground ring-2 ring-ring ring-offset-2 ring-offset-background",
        state === "completed" && "border-primary bg-primary text-primary-foreground",
        state === "inactive" && "border-border bg-muted text-muted-foreground",
        className
      )}
      {...props}
    >
      {Icon ? <Icon className="size-4" aria-hidden /> : step + 1}
    </span>
  )
}

function StepperTitle({ className, ...props }: ComponentProps<"span">) {
  const { state } = useStepperItemContext()

  return (
    <span
      data-slot="stepper-title"
      data-state={state}
      className={cn(
        "text-sm font-medium",
        state === "active" || state === "completed"
          ? "text-foreground"
          : "text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function StepperDescription({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="stepper-description"
      className={cn(
        "text-xs text-muted-foreground max-sm:hidden sm:max-w-44",
        className
      )}
      {...props}
    />
  )
}

function StepperSeparator({ className, ...props }: ComponentProps<"span">) {
  const { state } = useStepperItemContext()
  const { orientation } = useStepperContext()

  return (
    <span
      data-slot="stepper-separator"
      data-state={state}
      aria-hidden
      className={cn(
        "pointer-events-none absolute bg-border",
        state === "completed" && "bg-primary",
        orientation === "vertical"
          ? "top-10 left-4 h-[calc(100%-2.5rem)] w-px"
          : "top-10 left-4 h-[calc(100%-2.5rem)] w-px sm:top-4 sm:left-1/2 sm:h-px sm:w-full",
        className
      )}
      {...props}
    />
  )
}

export {
  Stepper,
  StepperItem,
  StepperTrigger,
  StepperIndicator,
  StepperTitle,
  StepperDescription,
  StepperSeparator,
}
export type { TStepperOrientation }
