import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { askPermission, notificationsSupported } from '../lib/notify';
import { Btn, Sheet } from './Sheet';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className="label mb-2">{title}</h3>
      <div className="overflow-hidden rounded-2xl bg-surface-2/60">{children}</div>
    </div>
  );
}

function Num({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      value={value}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      className="w-16 rounded-lg bg-bg px-2 py-1.5 text-center tabular-nums outline-none"
    />
  );
}

export function Settings({ onClose, onEditProgram }: { onClose: () => void; onEditProgram: (id: string) => void }) {
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const icsRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const reminder = s.base.settings.reminderMinutes;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(s.exportData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `planning-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (f: File) => {
    try {
      setMsg(s.importData(JSON.parse(await f.text())));
    } catch (e) {
      setMsg(`Import impossible : ${(e as Error).message}`);
    }
  };

  return (
    <Sheet onClose={onClose} title={<span className="text-[20px] font-bold">Réglages</span>}>
      <Section title="Programmes de sport">
        {Object.entries({ ...s.base.sportPrograms, ...s.programOverrides }).map(([id, p]) => (
          <button
            key={id}
            onClick={() => onEditProgram(id)}
            className="flex min-h-14 w-full items-center justify-between border-b border-line px-4 text-left last:border-0"
          >
            <span className="text-[15px] font-medium">{p.title}</span>
            <span className="text-[13px] text-muted">
              {p.start} · {p.duration} min · {p.exercises.length} exercices ›
            </span>
          </button>
        ))}
      </Section>

      <Section title="Clé d’accès">
        <div className="px-4 py-3">
          <input
            type="password"
            autoComplete="off"
            placeholder="Même valeur que ACCESS_KEY sur Vercel"
            defaultValue={s.accessKey}
            onBlur={(e) => {
              s.setAccessKey(e.target.value);
              s.refreshIcal();
            }}
            className="min-h-12 w-full rounded-xl bg-bg px-3 text-[16px] outline-none placeholder:text-muted"
            aria-label="Clé d’accès"
          />
          <p className="mt-2 text-[12px] leading-snug text-muted">
            Protège ton agenda : sans cette clé, le serveur refuse de donner tes événements.
          </p>
        </div>
      </Section>

      <Section title="Google Agenda">
        <div className="px-4 py-3 text-[14px]">
          {s.google.configured === false ? (
            <p className="text-muted">Non configuré : ajoute la variable GOOGLE_ICS_URL sur Vercel.</p>
          ) : (
            <p className="text-white/80">{s.google.raw.length} événements en mémoire (lecture seule).</p>
          )}
          {s.google.error && <p className="mt-1 text-[#ff6961]">{s.google.error}</p>}
          <p className="mt-1 text-muted">
            Dernière mise à jour : {s.google.fetchedAt ? new Date(s.google.fetchedAt).toLocaleString('fr-FR') : 'jamais'}
          </p>
        </div>
      </Section>

      <Section title="Emploi du temps de la fac">
        <div className="px-4 py-3 text-[14px]">
          <p className="text-white/80">
            {s.ical.raw.length} cours en mémoire
            {s.ical.origin === 'file' ? ' (importés d’un fichier, pas de mise à jour auto)' : ''}.
          </p>
          {s.ical.error && <p className="mt-1 text-[#ff6961]">Synchro auto : {s.ical.error}</p>}
          <p className="mt-1 text-muted">
            Dernière mise à jour :{' '}
            {s.ical.fetchedAt ? new Date(s.ical.fetchedAt).toLocaleString('fr-FR') : 'jamais'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn onClick={() => s.refreshIcal()}>{s.ical.loading ? 'Mise à jour…' : 'Rafraîchir'}</Btn>
            <Btn onClick={() => icsRef.current?.click()}>Importer .ics</Btn>
          </div>
          <input
            ref={icsRef}
            type="file"
            accept=".ics,text/calendar"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                setMsg(`${await s.importIcsFile(await f.text())} cours importés depuis le fichier.`);
              } catch (err) {
                setMsg(`Import .ics impossible : ${(err as Error).message}`);
              }
            }}
          />
        </div>
      </Section>

      <Section title="Temps de trajet (minutes)">
        {s.base.travel.map((r) => {
          const t = { ...r, ...s.travelOverrides[r.id] };
          return (
            <div key={r.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <span className="flex-1 text-[15px]">{r.label}</span>
              <span className="text-[12px] text-muted">aller</span>
              <Num value={t.minutesTo} onChange={(n) => s.setTravel(r.id, n, t.minutesBack)} />
              <span className="text-[12px] text-muted">retour</span>
              <Num value={t.minutesBack} onChange={(n) => s.setTravel(r.id, t.minutesTo, n)} />
            </div>
          );
        })}
      </Section>

      <Section title="Rappels">
        <div className="px-4 py-3 text-[14px]">
          {notificationsSupported() ? (
            <>
              <label className="flex items-center justify-between">
                <span className="text-[15px]">Rappel {reminder} min avant</span>
                <input
                  type="checkbox"
                  checked={s.notificationsOn}
                  className="h-6 w-6 accent-[#7c5cff]"
                  onChange={async (e) => {
                    if (e.target.checked) {
                      const ok = await askPermission();
                      s.setNotifications(ok);
                      if (!ok) setMsg('Notifications refusées par le téléphone.');
                    } else s.setNotifications(false);
                  }}
                />
              </label>
              <p className="mt-2 text-[12px] leading-snug text-muted">
                Limite : les rappels ne partent que si l’app est ouverte ou vient d’être quittée. Sur iPhone, il faut
                avoir installé l’app sur l’écran d’accueil (iOS 16.4 ou plus).
              </p>
            </>
          ) : (
            <p className="text-muted">
              Notifications non disponibles ici. Sur iPhone : Partager → « Sur l’écran d’accueil », puis ouvre l’app
              depuis l’icône.
            </p>
          )}
        </div>
      </Section>

      <Section title="Données">
        <div className="grid grid-cols-2 gap-2 p-3">
          <Btn onClick={exportJson}>Exporter JSON</Btn>
          <Btn onClick={() => fileRef.current?.click()}>Importer JSON</Btn>
          <Btn onClick={() => { s.restoreHidden(); setMsg('Événements masqués réaffichés.'); }}>Réafficher masqués</Btn>
          <Btn
            tone="danger"
            onClick={() => {
              if (confirm('Effacer tes ajouts locaux et revenir au planning.json ?')) {
                s.resetLocal();
                setMsg('Données locales réinitialisées.');
              }
            }}
          >
            Réinitialiser
          </Btn>
        </div>
        <p className="px-4 pb-3 text-[12px] leading-snug text-muted">
          Version du planning : v{s.base.version}
          {s.base.updatedAt ? ` (${s.base.updatedAt})` : ''}. Tes coches et ajouts sont stockés sur ce téléphone :
          exporte-les avant de changer d’appareil.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importJson(f);
            e.target.value = '';
          }}
        />
      </Section>

      {msg && <p className="mt-4 rounded-xl bg-surface-2 p-3 text-[14px]">{msg}</p>}
    </Sheet>
  );
}
