import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import { getViewer } from "@/lib/auth/viewer";

// Kept deliberately small, without the side menu: Next includes this page in the data of EVERY
// page of the site (it is the fallback of the root layout), so a full menu here doubled the size
// of each page load.
export default async function NotFound() {
  const viewer = await getViewer();
  const pending = viewer.role === "pending";
  return (
    <main className="main not-found">
      <h1 className="page-title">{pending ? "Account in attesa" : "Pagina non trovata"}</h1>
      {pending ? (
        <p>
          Il tuo account è stato creato, ma il Master deve ancora approvarlo. Fino ad allora puoi vedere solo le pagine
          pubbliche.
        </p>
      ) : (
        <p>Questa pagina non esiste, oppure non è ancora stata pubblicata. Prova a cercarla:</p>
      )}
      {!pending && <SearchBox />}
      <p>
        <Link href="/">← Torna alla pagina principale</Link>
      </p>
    </main>
  );
}
