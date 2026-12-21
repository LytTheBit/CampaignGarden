import { iconMarkup } from "@/lib/icons";

/** A Tabler icon by name (server component). Renders nothing for an unknown name. */
export default function Icon({ name, className = "icon" }: { name: string | null | undefined; className?: string }) {
  if (!name) return null;
  const markup = iconMarkup(name, className);
  if (!markup) return null;
  // The markup comes from the bundled Tabler set (scripts/build-icons.mjs), never from user input.
  return <span className="icon-wrap" dangerouslySetInnerHTML={{ __html: markup }} />;
}
