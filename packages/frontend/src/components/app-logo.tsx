import { LogoMark } from "@/components/logo-mark";
import { APP_NAME } from "@/lib/app";
import { cn } from "@/lib/utils";

type AppLogoProps = {
  className?: string;
  imageClassName?: string;
  textClassName?: string;
};

export const AppLogo = ({
  className,
  imageClassName,
  textClassName,
}: AppLogoProps) => (
  <div className={cn("flex items-center gap-2", className)}>
    <LogoMark className={cn("size-4.5! shrink-0", imageClassName)} />
    <span className={cn("font-semibold tracking-tight", textClassName)}>
      {APP_NAME}
    </span>
  </div>
);
