import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CircleDollarSign,
  Clock3,
  Crown,
  Gamepad2,
  Gift,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  WalletCards,
} from "lucide-react";

type Draw = {
  id: string;
  title: string;
  description: string;
  entry_fee: number;
  prize_amount: number;
  max_tickets: number;
  starts_at: number;
  closes_at: number;
  status: string;
  winner_user_id: string | null;
  winner_ticket_number?: string | null;
  winner_name?: string | null;
  ticket_count: number;
};
type Room = {
  id: string;
  title: string;
  entry_fee: number;
  prize_amount: number;
  pattern: string;
  status: string;
  starts_at: number;
  player_count: number;
  called_count: number;
  last_called?: number | null;
  last_called_at?: number | null;
  winner_user_id: string | null;
};
type Summary = {
  wallet_balance: number;
  stats: {
    games_played: number;
    tickets_purchased: number;
    total_winnings: number;
    bingo_wins: number;
  };
  draws: Draw[];
  rooms: Room[];
  tickets: Array<{ ticket_number: string; title: string; status: string }>;
  cards: Array<{
    id: string;
    room_id: string;
    card: number[];
    called: number[];
    title: string;
    status: string;
    pattern: string;
    is_winner: boolean;
  }>;
  transactions: Array<{
    id: string;
    amount: number;
    kind: string;
    description: string;
    created_at: number;
  }>;
};

async function api<T>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data.message || "The request could not be completed.");
  return data as T;
}
const money = (n: number) => `${Number(n || 0).toLocaleString()} ETB`;
const stamp = (n: number) =>
  new Date(n * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const idem = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const timeLeft = (timestamp: number) => {
  const seconds = Math.max(0, timestamp - Math.floor(Date.now() / 1000));
  if (!seconds) return "Starting now";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
};

export default function GamesPage({
  token,
  isAdmin,
  onNotice,
}: {
  token: string;
  isAdmin: boolean;
  onNotice: (message: string) => void;
}) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<"draws" | "bingo" | "history">("draws");
  const [drawForm, setDrawForm] = useState({
    title: "",
    description: "",
    entry_fee: "25",
    prize_amount: "1000",
    max_tickets: "100",
    starts_at: "",
    closes_at: "",
  });
  const [roomForm, setRoomForm] = useState({
    title: "",
    entry_fee: "25",
    prize_amount: "500",
    pattern: "horizontal",
    starts_at: "",
  });
  const load = useCallback(async () => {
    try {
      setError("");
      setData(await api<Summary>("/api/games/summary", token));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load games.");
    }
  }, [token]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [load]);
  async function act(key: string, fn: () => Promise<unknown>) {
    try {
      setBusy(key);
      await fn();
      await load();
      onNotice("Done. Your game activity is up to date.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy("");
    }
  }
  if (!data)
    return (
      <div className="games-loading">
        <LoaderCircle className="games-spin" />
        <span>Getting your games ready…</span>
        {error && <p>{error}</p>}
      </div>
    );
  const myCards = new Map(data.cards.map((card) => [card.room_id, card]));
  return (
    <div className="games-page">
      <header className="games-hero">
        <div className="games-hero-copy">
          <span className="games-kicker">
            <Sparkles size={14} /> A-PAY PLAY
          </span>
          <h1>
            Good things happen
            <br />
            <em>when you play.</em>
          </h1>
          <p>
            Every ticket comes from your A-Pay balance. Every win lands right
            back in your wallet.
          </p>
          <div className="games-hero-buttons">
            <button className="games-primary" onClick={() => setTab("draws")}>
              <Ticket size={16} />
              Explore draws
              <ArrowRight size={15} />
            </button>
            <button className="games-ghost" onClick={() => setTab("bingo")}>
              <Gamepad2 size={16} />
              Find a Bingo room
            </button>
          </div>
        </div>
        <div className="games-hero-art" aria-hidden="true">
          <div className="games-orbit games-orbit-one" />
          <div className="games-orbit games-orbit-two" />
          <div className="games-orb">
            <Trophy size={49} />
          </div>
          <div className="games-float games-float-ticket">
            <Ticket size={17} /> YOUR NEXT WIN
          </div>
          <div className="games-float games-float-star">✦</div>
        </div>
      </header>
      <section className="games-overview">
        <div className="games-balance">
          <div className="games-metric-label">
            <WalletCards size={15} />
            PLAY WALLET
          </div>
          <strong>{money(data.wallet_balance)}</strong>
          <span>Available from your A-Pay account</span>
        </div>
        <div className="games-metric">
          <span>
            <Gamepad2 size={15} />
            Games played
          </span>
          <strong>{data.stats.games_played}</strong>
          <small>Draws & Bingo</small>
        </div>
        <div className="games-metric">
          <span>
            <Ticket size={15} />
            Tickets
          </span>
          <strong>{data.stats.tickets_purchased}</strong>
          <small>Lucky Draw entries</small>
        </div>
        <div className="games-metric">
          <span>
            <Trophy size={15} />
            Winnings
          </span>
          <strong>{money(data.stats.total_winnings)}</strong>
          <small>Credited to your wallet</small>
        </div>
      </section>
      <div className="games-section-head">
        <div>
          <span className="games-kicker">PICK YOUR MOMENT</span>
          <h2>Games worth getting into</h2>
        </div>
        <button className="games-refresh" onClick={() => void load()}>
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>
      <nav className="games-tabs">
        <button
          className={tab === "draws" ? "active" : ""}
          onClick={() => setTab("draws")}
        >
          <Sparkles size={16} />
          Lucky Draws <span>{data.draws.length}</span>
        </button>
        <button
          className={tab === "bingo" ? "active" : ""}
          onClick={() => setTab("bingo")}
        >
          <Gamepad2 size={16} />
          Bingo rooms <span>{data.rooms.length}</span>
        </button>
        <button
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
        >
          <Clock3 size={16} />
          My activity
        </button>
      </nav>
      {isAdmin && tab === "draws" && data.draws.length > 0 && (
        <div className="games-draw-admin">
          {data.draws.map((draw) => (
            <div className="games-draw-admin-row" key={draw.id}>
              <span>
                <strong>{draw.title}</strong>
                <small>
                  {draw.status}
                  {draw.status === "completed" && draw.winner_name
                    ? ` · winner ${draw.winner_name} (${draw.winner_ticket_number})`
                    : ""}
                </small>
              </span>
              <div>
                {["active", "paused", "closed"]
                  .filter(
                    (status) =>
                      status !== draw.status && draw.status !== "completed",
                  )
                  .map((status) => (
                    <button
                      key={status}
                      disabled={busy === `draw-${draw.id}`}
                      onClick={() =>
                        void act(`draw-${draw.id}`, () =>
                          api(
                            `/api/games/admin/draws/${draw.id}/status`,
                            token,
                            {
                              method: "POST",
                              body: JSON.stringify({ status }),
                            },
                          ),
                        )
                      }
                    >
                      {status === "active"
                        ? "Publish"
                        : status === "paused"
                          ? "Pause"
                          : "Close entries"}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "draws" &&
        data.draws.some(
          (draw) => draw.status === "completed" && draw.winner_name,
        ) && (
          <section className="games-winners">
            <span className="games-kicker">
              <Trophy size={13} />
              RECENT WINNERS
            </span>
            {data.draws
              .filter((draw) => draw.status === "completed" && draw.winner_name)
              .map((draw) => (
                <div key={draw.id}>
                  <span>
                    <Crown size={16} />
                    <strong>{draw.winner_name}</strong>
                    <small>
                      won {draw.title} · ticket {draw.winner_ticket_number}
                    </small>
                  </span>
                  <b>{money(draw.prize_amount)}</b>
                </div>
              ))}
          </section>
        )}
      {error && (
        <div className="games-error">
          {error}
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      {tab === "draws" && (
        <div className="games-card-grid">
          {data.draws.map((draw, i) => (
            <article className={`draw-card draw-card-${i % 3}`} key={draw.id}>
              <div className="draw-card-top">
                <span className={`game-state state-${draw.status}`}>
                  {draw.status}
                </span>
                <span className="draw-gem">
                  <Gift size={17} />
                </span>
              </div>
              <div className="draw-prize-label">PRIZE POOL</div>
              <div className="draw-prize">{money(draw.prize_amount)}</div>
              <h3>{draw.title}</h3>
              <p>
                {draw.description ||
                  "Your next lucky moment could be one ticket away."}
              </p>
              <div className="draw-progress-copy">
                <span>
                  <Users size={14} />
                  {draw.ticket_count} / {draw.max_tickets} tickets
                </span>
                <span>
                  {Math.round(
                    Math.min(100, (draw.ticket_count / draw.max_tickets) * 100),
                  )}
                  %
                </span>
              </div>
              <div className="draw-progress">
                <i
                  style={{
                    width: `${Math.min(100, (draw.ticket_count / draw.max_tickets) * 100)}%`,
                  }}
                />
              </div>
              <div className="draw-meta">
                <span>
                  <Clock3 size={14} />
                  {draw.status === "upcoming" ? `Opens in ${timeLeft(draw.starts_at)}` : `Closes in ${timeLeft(draw.closes_at)}`}
                </span>
                <strong>
                  {money(draw.entry_fee)} <small>/ ticket</small>
                </strong>
              </div>
              {draw.status === "completed" ? (
                <div className="game-complete">
                  <Crown size={16} />
                  Draw complete · winner announced
                </div>
              ) : (
                <button
                  className="games-join"
                  disabled={
                    busy === draw.id ||
                    draw.status !== "active" ||
                    draw.ticket_count >= draw.max_tickets
                  }
                  onClick={() =>
                    void act(draw.id, () =>
                      api(`/api/games/draws/${draw.id}/tickets`, token, {
                        method: "POST",
                        headers: { "Idempotency-Key": idem() },
                      }),
                    )
                  }
                >
                  {busy === draw.id ? "Entering…" : "Get a ticket"}
                  <ArrowRight size={15} />
                </button>
              )}
            </article>
          ))}
          {data.draws.length === 0 && (
            <Empty
              icon={<Ticket />}
              title="The next draw is on its way"
              text="New Lucky Draws will show up here as soon as they open."
            />
          )}
        </div>
      )}
      {tab === "bingo" && (
        <>
          <div className="games-card-grid">
            {data.rooms.map((room) => {
              const card = myCards.get(room.id);
              return (
                <article className="bingo-room-card" key={room.id}>
                  <div className="draw-card-top">
                    <span className={`game-state state-${room.status}`}>
                      {room.status}
                    </span>
                    <span className="bingo-player-count">
                      <Users size={14} />
                      {room.player_count} players
                    </span>
                  </div>
                  <div className="bingo-room-icon">
                    <Gamepad2 size={25} />
                    <span>75 balls · {room.status === "waiting" ? `Starts in ${timeLeft(room.starts_at)}` : "1 big win"}</span>
                  </div>
                  <h3>{room.title}</h3>
                  <div className="bingo-details">
                    <span>Winning pattern</span>
                    <strong>{room.pattern.replace("_", " ")}</strong>
                  </div>
                  <div className="bingo-details">
                    <span>Prize</span>
                    <strong>{money(room.prize_amount)}</strong>
                  </div>
                  <div className="bingo-details">
                    <span>Called</span>
                    <strong>{room.called_count} numbers</strong>
                  </div>
                  {room.last_called && <div className="bingo-latest-call" aria-live="polite"><small>LAST BALL CALLED</small><strong>{room.last_called}</strong><span>{room.called_count} of 75</span></div>}
                  {card && (
                    <BingoCard
                      cardId={card.id}
                      card={card.card}
                      called={card.called}
                      winner={card.is_winner}
                    />
                  )}
                  {card?.is_winner ? (
                    <div className="game-complete">
                      <Crown size={16} />
                      Winner! Prize added to your wallet
                    </div>
                  ) : card && room.status === "active" ? (
                    <button
                      className="games-join"
                      disabled={busy === room.id}
                      onClick={() =>
                        void act(room.id, () =>
                          api(
                            `/api/games/bingo/rooms/${room.id}/claim`,
                            token,
                            { method: "POST" },
                          ),
                        )
                      }
                    >
                      {busy === room.id ? "Checking…" : "Claim Bingo"}
                      <Trophy size={15} />
                    </button>
                  ) : card ? (
                    <div className="bingo-waiting">
                      {room.status === "completed"
                        ? "Game complete"
                        : room.status === "active" ? "Your card is ready. Numbers are called automatically; tap called numbers to daub." : "You're in! Waiting for the game to start."}
                    </div>
                  ) : (
                    <button
                      className="games-join"
                      disabled={busy === room.id || room.status !== "waiting"}
                      onClick={() =>
                        void act(room.id, () =>
                          api(`/api/games/bingo/rooms/${room.id}/join`, token, {
                            method: "POST",
                            headers: { "Idempotency-Key": idem() },
                          }),
                        )
                      }
                    >
                      {busy === room.id
                        ? "Joining…"
                        : `Join for ${money(room.entry_fee)}`}
                      <ArrowRight size={15} />
                    </button>
                  )}
                </article>
              );
            })}
            {data.rooms.length === 0 && (
              <Empty
                icon={<Gamepad2 />}
                title="No rooms are open yet"
                text="Check back soon for the next Bingo game."
              />
            )}
          </div>
          {isAdmin &&
            data.rooms
              .filter((room) => room.status === "waiting")
              .map((room) => (
                <div className="games-draw-admin-row" key={`start-${room.id}`}>
                  <span>
                    <strong>{room.title}</strong>
                    <small>
                      {room.player_count} players · scheduled{" "}
                      {stamp(room.starts_at)}
                    </small>
                  </span>
                  <button
                    disabled={
                      busy === `start-${room.id}` ||
                      room.starts_at > Date.now() / 1000
                    }
                    onClick={() =>
                      void act(`start-${room.id}`, () =>
                        api(
                          `/api/games/admin/bingo/rooms/${room.id}/start`,
                          token,
                          { method: "POST" },
                        ),
                      )
                    }
                  >
                    Start room
                  </button>
                </div>
              ))}
          {data.rooms
            .filter((r) => r.status === "active")
            .map((room) => (
              <div className="bingo-live-bar" key={room.id}>
                <span className="games-live-dot" />
                LIVE ROOM <strong>{room.title}</strong>
                <span>{room.called_count} numbers called</span>
                {isAdmin && (
                  <button
                    onClick={() =>
                      void act(`call-${room.id}`, () =>
                        api(
                          `/api/games/admin/bingo/rooms/${room.id}/call`,
                          token,
                          { method: "POST" },
                        ),
                      )
                    }
                    disabled={busy === `call-${room.id}`}
                  >
                    Call next number
                  </button>
                )}
              </div>
            ))}
        </>
      )}
      {tab === "history" && (
        <div className="games-history-grid">
          <section className="games-history-panel">
            <h3>
              <Ticket size={17} />
              Your tickets
            </h3>
            {data.tickets.length ? (
              data.tickets.map((ticket, i) => (
                <div
                  className="games-history-row"
                  key={`${ticket.ticket_number}-${i}`}
                >
                  <span className="history-icon">
                    <Ticket size={15} />
                  </span>
                  <span>
                    <strong>{ticket.title}</strong>
                    <small>{ticket.status}</small>
                  </span>
                  <b>{ticket.ticket_number}</b>
                </div>
              ))
            ) : (
              <p className="games-muted">
                Your draw entries will show up here.
              </p>
            )}
          </section>
          <section className="games-history-panel">
            <h3>
              <CircleDollarSign size={17} />
              Wallet activity
            </h3>
            {data.transactions.length ? (
              data.transactions.map((tx) => (
                <div className="games-history-row" key={tx.id}>
                  <span
                    className={`history-icon ${tx.amount > 0 ? "history-win" : ""}`}
                  >
                    {tx.amount > 0 ? (
                      <Trophy size={15} />
                    ) : (
                      <WalletCards size={15} />
                    )}
                  </span>
                  <span>
                    <strong>{tx.description}</strong>
                    <small>{stamp(tx.created_at)}</small>
                  </span>
                  <b className={tx.amount > 0 ? "amount-win" : ""}>
                    {tx.amount > 0 ? "+" : ""}
                    {money(tx.amount)}
                  </b>
                </div>
              ))
            ) : (
              <p className="games-muted">
                Game entries and prizes will appear here.
              </p>
            )}
          </section>
        </div>
      )}
      {isAdmin && (
        <section className="games-admin">
          <div className="games-admin-heading">
            <div className="admin-icon">
              <ShieldCheck size={17} />
            </div>
            <div>
              <span className="games-kicker">PLATFORM CONTROLS</span>
              <h2>Open a new game</h2>
            </div>
          </div>
          <div className="games-admin-forms">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const body = {
                  ...drawForm,
                  entry_fee: Number(drawForm.entry_fee),
                  prize_amount: Number(drawForm.prize_amount),
                  max_tickets: Number(drawForm.max_tickets),
                  starts_at: Math.floor(
                    new Date(drawForm.starts_at).getTime() / 1000,
                  ),
                  closes_at: Math.floor(
                    new Date(drawForm.closes_at).getTime() / 1000,
                  ),
                };
                void act("create-draw", async () => {
                  await api("/api/games/admin/draws", token, {
                    method: "POST",
                    body: JSON.stringify(body),
                  });
                  setDrawForm({ ...drawForm, title: "", description: "" });
                });
              }}
            >
              <h3>
                <Ticket size={16} />
                Create Lucky Draw
              </h3>
              <input
                placeholder="Draw title"
                required
                value={drawForm.title}
                onChange={(e) =>
                  setDrawForm({ ...drawForm, title: e.target.value })
                }
              />
              <input
                placeholder="Short description"
                value={drawForm.description}
                onChange={(e) =>
                  setDrawForm({ ...drawForm, description: e.target.value })
                }
              />
              <div className="games-input-row">
                <input
                  aria-label="Ticket price"
                  type="number"
                  min="1"
                  placeholder="Ticket ETB"
                  value={drawForm.entry_fee}
                  onChange={(e) =>
                    setDrawForm({ ...drawForm, entry_fee: e.target.value })
                  }
                />
                <input
                  aria-label="Prize"
                  type="number"
                  min="0"
                  placeholder="Prize ETB"
                  value={drawForm.prize_amount}
                  onChange={(e) =>
                    setDrawForm({ ...drawForm, prize_amount: e.target.value })
                  }
                />
                <input
                  aria-label="Ticket limit"
                  type="number"
                  min="1"
                  placeholder="Ticket cap"
                  value={drawForm.max_tickets}
                  onChange={(e) =>
                    setDrawForm({ ...drawForm, max_tickets: e.target.value })
                  }
                />
              </div>
              <div className="games-input-row">
                <label>
                  Opens
                  <input
                    required
                    type="datetime-local"
                    value={drawForm.starts_at}
                    onChange={(e) =>
                      setDrawForm({ ...drawForm, starts_at: e.target.value })
                    }
                  />
                </label>
                <label>
                  Closes
                  <input
                    required
                    type="datetime-local"
                    value={drawForm.closes_at}
                    onChange={(e) =>
                      setDrawForm({ ...drawForm, closes_at: e.target.value })
                    }
                  />
                </label>
              </div>
              <button className="games-join">
                <Plus size={15} />
                Create draw
              </button>
            </form>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const body = {
                  ...roomForm,
                  entry_fee: Number(roomForm.entry_fee),
                  prize_amount: Number(roomForm.prize_amount),
                  starts_at: Math.floor(
                    new Date(roomForm.starts_at).getTime() / 1000,
                  ),
                };
                void act("create-room", async () => {
                  await api("/api/games/admin/bingo/rooms", token, {
                    method: "POST",
                    body: JSON.stringify(body),
                  });
                  setRoomForm({ ...roomForm, title: "" });
                });
              }}
            >
              <h3>
                <Gamepad2 size={16} />
                Create Bingo room
              </h3>
              <input
                placeholder="Room name"
                required
                value={roomForm.title}
                onChange={(e) =>
                  setRoomForm({ ...roomForm, title: e.target.value })
                }
              />
              <div className="games-input-row">
                <input
                  aria-label="Entry fee"
                  type="number"
                  min="1"
                  value={roomForm.entry_fee}
                  onChange={(e) =>
                    setRoomForm({ ...roomForm, entry_fee: e.target.value })
                  }
                />
                <input
                  aria-label="Prize pool"
                  type="number"
                  min="0"
                  value={roomForm.prize_amount}
                  onChange={(e) =>
                    setRoomForm({ ...roomForm, prize_amount: e.target.value })
                  }
                />
                <select
                  value={roomForm.pattern}
                  onChange={(e) =>
                    setRoomForm({ ...roomForm, pattern: e.target.value })
                  }
                >
                  <option value="horizontal">Horizontal</option>
                  <option value="vertical">Vertical</option>
                  <option value="diagonal">Diagonal</option>
                  <option value="full_house">Full house</option>
                </select>
              </div>
              <label>
                Starts at
                <input
                  required
                  type="datetime-local"
                  value={roomForm.starts_at}
                  onChange={(e) =>
                    setRoomForm({ ...roomForm, starts_at: e.target.value })
                  }
                />
              </label>
              <button className="games-join">
                <Plus size={15} />
                Create room
              </button>
            </form>
          </div>
          <p className="games-admin-note">
            Draws finalize automatically at close time and pay one secure random
            winner. Use the active Bingo room controls to call numbers.
          </p>
        </section>
      )}
      <footer className="games-footer">
        <ShieldCheck size={15} />
        Secure A-Pay wallet payments · Verified, auditable prize payouts
      </footer>
    </div>
  );
}
function BingoCard({
  cardId,
  card,
  called,
  winner,
}: {
  cardId: string;
  card: number[];
  called: number[];
  winner: boolean;
}) {
  const [daubed, setDaubed] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem(`apay_bingo_daubed_${cardId}`) || "[]") as number[]; }
    catch { return []; }
  });
  useEffect(() => { localStorage.setItem(`apay_bingo_daubed_${cardId}`, JSON.stringify(daubed)); }, [cardId, daubed]);
  return (
    <div className="bingo-card">
      <div className="bingo-letters">
        {["B", "I", "N", "G", "O"].map((x) => (
          <b key={x}>{x}</b>
        ))}
      </div>
      <div className="bingo-grid">
        {card.map((n, i) => (
          <button
            key={i}
            type="button"
            aria-label={n === 0 ? "Free center" : `Number ${n}${called.includes(n) ? ", called" : ""}`}
            disabled={n !== 0 && !called.includes(n)}
            onClick={() => setDaubed((current) => current.includes(n) ? current.filter((value) => value !== n) : [...current, n])}
            className={`${n === 0 ? "free marked" : ""} ${called.includes(n) ? "called" : ""} ${daubed.includes(n) ? "marked" : ""}`}
          >
            {n === 0 ? "★" : n}
          </button>
        ))}
      </div>
      {winner && <div className="bingo-card-winner">BINGO!</div>}
    </div>
  );
}
function Empty({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="games-empty">
      <span>{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
