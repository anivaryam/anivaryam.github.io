import { forwardRef } from "react";
import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** One named, keyboard-accessible action for the converter and its dialogs. */
export const WordToHtmlAction = forwardRef<HTMLButtonElement, ButtonProps & { title: string }>(
  ({ title, className, variant = "ghost", children, ...props }, ref) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          type="button"
          size="icon"
          variant={variant}
          title={title}
          aria-label={title}
          {...props}
          className={cn("w2h-action", className)}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent className="w2h-surface w2h-tooltip" collisionPadding={8}>
          {props["aria-label"] || title}
        </TooltipContent>
      </TooltipPortal>
    </Tooltip>
  ),
);
WordToHtmlAction.displayName = "WordToHtmlAction";
