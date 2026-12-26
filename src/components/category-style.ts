import { Bath, Cable, Cog, Droplets, Lightbulb, Package, Plug, Spline, ToggleRight, Wrench, Zap, type LucideIcon } from "lucide-react";

const STYLES: [RegExp, LucideIcon, string][] = [
  [/wire|cable/i, Cable, "bg-orange-50 text-orange-600"],
  [/switch|socket/i, ToggleRight, "bg-indigo-50 text-indigo-600"],
  [/light|led/i, Lightbulb, "bg-yellow-50 text-yellow-600"],
  [/accessor/i, Plug, "bg-purple-50 text-purple-600"],
  [/pump|motor/i, Cog, "bg-slate-100 text-slate-600"],
  [/sanitary/i, Bath, "bg-cyan-50 text-cyan-600"],
  [/pipe|fitting/i, Spline, "bg-teal-50 text-teal-600"],
  [/plumb/i, Droplets, "bg-blue-50 text-blue-600"],
  [/tool|hardware/i, Wrench, "bg-stone-100 text-stone-600"],
  [/electric/i, Zap, "bg-amber-50 text-amber-600"],
];

/** Icon and colour shown for a category, and for products that have no photo yet. */
export function categoryStyle(name = ""): { Icon: LucideIcon; tone: string } {
  const match = STYLES.find(([pattern]) => pattern.test(name));
  return match ? { Icon: match[1], tone: match[2] } : { Icon: Package, tone: "bg-slate-100 text-slate-500" };
}
