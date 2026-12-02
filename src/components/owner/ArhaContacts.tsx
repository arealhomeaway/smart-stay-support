import { Mail, Phone } from "lucide-react";
import type { ArhaContact, ContactSeat, ContactsView } from "@/lib/arha-contacts";
import { contactMethodLabel } from "@/lib/contact-preference";

function ContactLinks({ email, phone, preferredContactMethod }: Partial<Pick<ContactSeat, "email" | "phone" | "preferredContactMethod">>) {
  const preferred = contactMethodLabel(preferredContactMethod);
  if (!email && !phone && !preferred) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 text-xs">
      {preferred ? <span className="text-muted-foreground">Prefers {preferred}</span> : null}
      {email ? (
        <a
          href={`mailto:${email}`}
          className="inline-flex min-h-11 items-center gap-1.5 break-all text-primary underline-offset-4 hover:underline"
        >
          <Mail className="size-3.5 shrink-0" /> {email}
        </a>
      ) : null}
      {phone ? (
        <a
          href={`tel:${phone.replace(/[^\d]/g, "")}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-primary underline-offset-4 hover:underline"
        >
          <Phone className="size-3.5" /> {phone}
        </a>
      ) : null}
    </div>
  );
}

function ContactRow({ contact }: { contact: ArhaContact }) {
  return (
    <li className="rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">{contact.name}</p>
      <p className="text-xs text-muted-foreground">{contact.role}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{contact.use}</p>
      <ContactLinks email={contact.email} phone={contact.phone} />
    </li>
  );
}

/** Who to talk to, in the order the homeowner should try them. */
export function ArhaContacts({ contacts, supports = null, loadError = false, onRetry }: { contacts: ContactsView; supports?: string | null; loadError?: boolean; onRetry?: () => void }) {
  return (
    <section
      aria-labelledby="owner-contacts-heading"
      className="rounded-xl border border-border bg-card p-5 shadow-card"
    >
      <h2 id="owner-contacts-heading" className="font-display text-lg font-semibold">
        My Team
      </h2>
      {supports ? <p className="mt-1 text-sm text-muted-foreground">Supporting {supports}</p> : null}
      {loadError ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <span>We could not load this home's team.</span>
          {onRetry ? <button type="button" onClick={onRetry} className="min-h-11 font-medium text-primary underline-offset-4 hover:underline">Try again</button> : null}
        </div>
      ) : null}

      {contacts.primary && (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Your primary contact
          </p>
          <ul className="mt-2 grid gap-2">
            <ContactRow contact={contacts.primary} />
          </ul>
        </div>
      )}

      {contacts.dayToDay.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Day to day
          </p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {contacts.dayToDay.map((s) => (
              <li key={s.seat} className="rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">{s.name ?? s.seat}</p>
                {s.name === s.seat ? null : (
                  <p className="text-xs text-muted-foreground">
                    {s.name ? s.seat : "Assigned shortly: use an escalation contact meanwhile"}
                  </p>
                )}
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{s.note}</p>
                <ContactLinks email={s.email} phone={s.phone} preferredContactMethod={s.preferredContactMethod} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Escalation
        </p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {contacts.escalation.map((c) => (
            <ContactRow key={c.name} contact={c} />
          ))}
        </ul>
      </div>
    </section>
  );
}
