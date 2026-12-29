import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { SnapshotKey, SnapshotOptions } from '../src/use-revision-read.js';
import { useTransport, type Entry } from './transport.js';
import { decodeDesk, supplierEntity, type View, type DeskData } from './catalog.js';
import { EffectViewer, QueryViewer, numberOf, subject, plant } from './viewer.js';
import { initialConditions, ReadConditions, useTabLink } from './conditions.js';
import { Icon } from './icons.js';
import './style.css';

const views = [
  {name:'drawing', label:'Drawing', icon:'cube'},
  {name:'search', label:'Part search', icon:'search'},
  {name:'supplier-history', label:'Supplier history', icon:'clock'},
] as const;

function LogRow({ row, manual }: { row: Entry; manual: boolean }) {
  const ignored = row.response?.startsWith('late');
  const failed = row.response === 'failed' || row.response === 'rejected';
  const label = ignored ? 'Ignored' : row.response === 'rejected' ? 'Rejected'
    : failed ? 'Failed' : row.response ? 'Loaded' : 'Waiting';
  const icon = ignored ? 'skip' : failed ? 'warn' : row.response ? 'tick' : 'clock';
  return (
    <li>
      <span className="index">{numberOf(row.number)}</span>
      <div className="description">
        <strong>{subject(row.key)}</strong>
        <small>
          {plant(row.key.plant)} · {row.key.workspace === 'lab' ? 'Lab' : 'Studio'} · #{row.key.snapshot}
          {ignored && (row.response === 'late success' ? ' · Late result' : ' · Late error')}
        </small>
      </div>
      {!row.response && manual ? (
        <div className="reply">
          <button onClick={() => row.deliver(true)} aria-label={`Return request ${row.number}`}>
            Return
          </button>
          <button onClick={() => row.deliver(false)} aria-label={`Fail request ${row.number}`}>
            Fail
          </button>
        </div>
      ) : (
        <span className={`status ${label.toLowerCase()}`}>
          <Icon name={icon} size={16} />
          {label}
        </span>
      )}
    </li>
  );
}

type Reader = typeof initialConditions.reader;

function Desk({ animate, startReader, restart }: {
  animate: boolean;
  startReader: Reader;
  restart: (play: boolean, reader?: Reader) => void;
}) {
  const [mode, setMode] = useState<'seed' | 'play' | 'live'>(animate ? 'play' : 'seed');
  const [scope, setScope] = useState('west');
  const [revision, setRevision] = useState('A');
  const [search, setSearch] = useState('rail');
  const [view, setView] = useState<View>('drawing');
  const [supplier,setSupplier] = useState('S7');
  const [part,setPart] = useState('0007');
  const [days,setDays] = useState('30');
  const [preview,setPreview] = useState(false);
  const [conditions,configure] = useState({...initialConditions,reader:startReader});
  const {online,granted,epoch,reader,workspace,snapshot,format,linked} = conditions;
  const {connection,recheck} = useTabLink(linked);
  const [mounted, setMounted] = useState(true);
  const [manual, setManual] = useState(false);
  const locked = mode !== 'live';
  const accessEpoch = String(epoch);
  const { log, load } = useTransport(manual || locked, format, accessEpoch);
  const key: SnapshotKey = {
    view, workspace, plant: scope, revision, accessEpoch,
    entity: view === 'drawing' ? '0007' : view === 'search' ? search : supplierEntity(supplier,part,days),
    source: view === 'supplier-history' ? 'receipts' : 'catalog',
    snapshot: String(snapshot), contract: view + '.v1',
  };
  const options: SnapshotOptions<DeskData> = {
    key, online, access: granted ? 'granted' : 'revoked', load, decode: decodeDesk(key),
  };
  const Viewer = reader === 'query' ? QueryViewer : EffectViewer;

  // The starting example runs through the real hook. Replay spaces out the
  // same events so the operator can watch replies arrive in a different order.
  useEffect(() => {
    if (!log.length || mode === 'live') return;
    const step = () => {
      if (log.length === 1) setRevision('B');
      else if (log.length === 2) setRevision('A');
      else if (!log[2]!.response) log[2]!.deliver(true);
      else if (!log[0]!.response) log[0]!.deliver(true);
      else if (!log[1]!.response) log[1]!.deliver(false);
      else setMode('live');
    };
    if (mode === 'seed') return step();
    const timer = window.setTimeout(step, 650);
    return () => window.clearTimeout(timer);
  }, [log, mode]);

  const ignored = log.filter((row) => row.response?.startsWith('late')).length;
  return (
    <main>
      <div className="intro">
        <div>
          <h1>Revision desk.</h1>
          <p>Switch revisions and see what happens when replies arrive out of order.</p>
        </div>
        <button className="primary" disabled={locked} onClick={() => restart(true,reader)}>
          <Icon name="play" size={18} />
          {locked ? 'Replaying…' : 'Replay A → B → A'}
        </button>
      </div>
      <div className="workbench">
        <section className="panel workspace" aria-label="Part viewer">
          <div className="toolbar">
            <div className="tabs" role="group" aria-label="View">
              {views.map(({name,label,icon}) => (
                <button
                  key={name}
                  aria-pressed={view === name}
                  disabled={locked}
                  onClick={() => setView(name)}
                >
                  <Icon name={icon} />
                  {label}
                </button>
              ))}
            </div>
            <label className="plant">
              <Icon name="plant" />
              <select
                disabled={locked}
                value={scope}
                aria-label="Plant"
                onChange={(e) => setScope(e.target.value)}
              >
                <option value="west">West plant</option>
                <option value="east">East plant</option>
              </select>
              <Icon name="drop" size={16} />
            </label>
          </div>
          {mounted ? (
            <>
              {view === 'search' && granted && (
                <label className="search">
                  Find a part
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Name or part number"
                  />
                </label>
              )}
              {view === 'search' && granted && (
                <label className="switch preview-option">
                  <input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} />
                  <span aria-hidden="true" />Preview previous search
                  <small>30 s</small>
                </label>
              )}
              {view === 'supplier-history' && granted && (
                <div className="filters row">
                  <label>Supplier
                    <select value={supplier} onChange={e => setSupplier(e.target.value)}>
                      <option>S7</option>
                      <option>S8</option>
                    </select>
                  </label>
                  <label>Part
                    <select value={part} onChange={e => setPart(e.target.value)}>
                      <option value="0007">0007 · Guide rail</option>
                      <option value="0012">0012 · Rail stop</option>
                    </select>
                  </label>
                  <label>History window
                    <select value={days} onChange={e => setDays(e.target.value)}>
                      <option value="30">Last 30 days</option>
                      <option value="90">Last 90 days</option>
                    </select>
                  </label>
                </div>
              )}
              <Viewer options={options} locked={locked} selectRevision={setRevision}
                preview={preview} recheck={recheck} />
            </>
          ) : (
            <div className="empty">Viewer closed. Late replies still appear in the log.</div>
          )}
          <button className="toggle-view plain" disabled={locked} onClick={() => setMounted(!mounted)}>
            <Icon name={mounted ? 'off' : 'eye'} />
            {mounted ? 'Close viewer' : 'Open viewer'}
          </button>
        </section>
        <aside className="panel log" aria-labelledby="log-title">
          <div className="log-head">
            <h2 id="log-title">Request log</h2>
            <button className="plain" onClick={() => restart(false)}>
              <Icon name="reset" />
              Reset
            </button>
          </div>
          <div className="log-controls">
            <label className="switch">
              <input
                type="checkbox"
                checked={manual}
                disabled={locked || !granted}
                onChange={(e) => setManual(e.target.checked)}
              />
              <span aria-hidden="true" />
              Hold replies
            </label>
            <p>
              {!granted ? 'Access revoked. Previous requests have been cleared.' : manual
                ? 'Open or refresh a view, then return or fail each request below.'
                : 'Turn on to deliver each reply yourself.'}
            </p>
          </div>
          <ol aria-label="Newest requests first" tabIndex={log.length ? 0 : undefined} reversed>
            {log
              .slice()
              .reverse()
              .map((row) => (
                <LogRow key={row.number} row={row} manual={manual} />
              ))}
          </ol>
          <div className="outcome" role="status">
            <strong>
              {locked
                ? 'Replaying the switch…'
                : ignored === 1
                  ? '1 late reply ignored.'
                  : `${ignored} late replies ignored.`}
            </strong>
            <p>
              {locked
                ? 'Watch which request supplies the drawing.'
                : 'Only the latest active request can change the view.'}
            </p>
          </div>
        </aside>
      </div>
      <ReadConditions state={conditions} locked={locked} connection={connection}
        update={patch => configure(previous => ({...previous,...patch}))} />
    </main>
  );
}

function App() {
  const [run, setRun] = useState({ key: 0, animate: false, reader:initialConditions.reader });
  const help = useRef<HTMLDialogElement>(null);
  return (
    <>
      <header>
        <div className="bar">
          <div className="identity">
            <Icon name="layers" size={28} />
            Read lab
          </div>
          <button className="plain" onClick={() => help.current?.showModal()}>
            <Icon name="help" />
            How it works
          </button>
        </div>
      </header>
      <Desk
        key={run.key}
        animate={run.animate}
        startReader={run.reader}
        restart={(animate,reader='effect') => setRun(current => ({ key: current.key + 1, animate, reader }))}
      />
      <footer>Local demo · Fictional parts and plant data</footer>
      <dialog ref={help} aria-labelledby="help-title">
        <div className="log-head">
          <h2 id="help-title">Try a late reply.</h2>
          <button aria-label="Close help" className="plain" onClick={() => help.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <p>
          Requests 01 and 03 both ask for revision A. The newer one finishes first. The older drawing and
          the error from B must stay off the screen.
        </p>
        <ol>
          <li>
            Turn on <b>Hold replies</b> and select revision B, then A.
          </li>
          <li>
            Return the newest request. Fail the older one. Check which request the viewer still shows.
          </li>
          <li>
            Try a refresh, switch plants, cancel a read, or close and reopen the viewer. Each starts or
            retires a separate read.
          </li>
        </ol>
        <p>Choose Supplier history to change the supplier, part or time window. Read conditions lets you
          switch readers and test a new snapshot, an offline viewer or revoked access.</p>
        <p>Reset starts the example again with fresh local data.</p>
      </dialog>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
