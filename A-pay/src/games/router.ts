import crypto from "node:crypto";
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { getDatabase } from "../db/connection.js";
import { transactionRepository } from "../db/repositories/transaction.repository.js";
import type { AuthUser } from "../apay/types.js";

const now = () => Math.floor(Date.now() / 1000);
const id = (prefix: string) =>
  `${prefix}_${crypto.randomBytes(12).toString("hex")}`;
type Guard = (req: Request, res: Response, next: NextFunction) => void;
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
  winner_ticket_id: string | null;
  winner_ticket_number?: string | null;
  winner_name?: string | null;
  created_by: string;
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

function audit(
  actorId: string,
  action: string,
  type: string,
  entityId: string,
  details: unknown,
) {
  getDatabase()
    .prepare(
      "INSERT INTO game_audit_logs (id,actor_id,action,entity_type,entity_id,details_json,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(
      id("audit"),
      actorId,
      action,
      type,
      entityId,
      JSON.stringify(details),
      now(),
    );
}

function finalizeExpiredDraws() {
  const db = getDatabase();
  const timestamp = now();
  db.transaction(() => {
    db.prepare(
      "UPDATE lucky_draws SET status='active' WHERE status='upcoming' AND starts_at<=? AND closes_at>?",
    ).run(timestamp, timestamp);
    db.prepare(
      "UPDATE lucky_draws SET status='closed' WHERE status='active' AND closes_at<=?",
    ).run(timestamp);
    const expired = db
      .prepare(
        "SELECT * FROM lucky_draws WHERE status='closed' AND closes_at<=? AND finalized_at IS NULL",
      )
      .all(timestamp) as Draw[];
    for (const draw of expired) {
      const tickets = db
        .prepare(
          "SELECT id,user_id,ticket_number FROM lucky_draw_tickets WHERE draw_id=?",
        )
        .all(draw.id) as Array<{
        id: string;
        user_id: string;
        ticket_number: string;
      }>;
      if (!tickets.length) {
        db.prepare(
          "UPDATE lucky_draws SET status='completed',finalized_at=? WHERE id=? AND finalized_at IS NULL",
        ).run(timestamp, draw.id);
        audit(
          draw.created_by,
          "draw_completed_without_entries",
          "lucky_draw",
          draw.id,
          {},
        );
        continue;
      }
      const winner = tickets[crypto.randomInt(tickets.length)];
      const won = db
        .prepare(
          "UPDATE lucky_draws SET status='completed',winner_user_id=?,winner_ticket_id=?,finalized_at=? WHERE id=? AND finalized_at IS NULL",
        )
        .run(winner.user_id, winner.id, timestamp, draw.id);
      if (won.changes && draw.prize_amount > 0)
        recordMovement(
          winner.user_id,
          draw.prize_amount,
          `draw_prize:${draw.id}`,
          "prize",
          `Lucky Draw prize: ${draw.title}`,
        );
      if (won.changes)
        audit(draw.created_by, "draw_finalized", "lucky_draw", draw.id, {
          winner_ticket: winner.ticket_number,
          winner_user_id: winner.user_id,
          prize: draw.prize_amount,
          ticket_count: tickets.length,
          automatic: true,
        });
    }
  }).immediate();
}

function walletBalance(userId: string): number {
  return transactionRepository.getStats(userId).total_balance_etb;
}

function recordMovement(
  userId: string,
  amount: number,
  reference: string,
  kind: "draw_entry" | "bingo_entry" | "prize",
  description: string,
) {
  const amountAbs = Math.abs(amount);
  const orderId = `game_${crypto.createHash("sha256").update(reference).digest("hex").slice(0, 32)}`;
  transactionRepository.insert({
    order_id: orderId,
    type: amount < 0 ? "withdrawal" : "deposit",
    payment_system: "apay_wallet",
    amount: amountAbs,
    currency: "ETB",
    status: "Success",
    custom_transaction_id: reference,
    custom_user_id: userId,
    merchant_id: userId,
    system_fee: 0,
    net_amount: amountAbs,
    fee_rate: 0,
    created_at: now(),
  });
  getDatabase()
    .prepare(
      "INSERT INTO game_wallet_entries (id,user_id,amount,reference,kind,description,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(id("wtx"), userId, amount, reference, kind, description, now());
}

function charge(
  userId: string,
  amount: number,
  kind: "draw_entry" | "bingo_entry",
  reference: string,
  description: string,
) {
  if (walletBalance(userId) < amount)
    throw Object.assign(new Error("Insufficient A-Pay wallet balance"), {
      status: 402,
    });
  recordMovement(userId, -amount, reference, kind, description);
}

function makeCard(): number[] {
  const columns: number[][] = [];
  for (let col = 0; col < 5; col++) {
    const pool = Array.from({ length: 15 }, (_, i) => col * 15 + i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    columns.push(pool.slice(0, 5));
  }
  const values = Array.from({ length: 5 }, (_, row) =>
    Array.from({ length: 5 }, (_, col) => columns[col][row]),
  ).flat();
  values[12] = 0;
  return values;
}

function callBingoNumber(roomId: string, actorId: string, automatic = false) {
  const db = getDatabase();
  return db.transaction(() => {
    const room = db.prepare("SELECT id,status FROM bingo_rooms WHERE id=? AND status='active'")
      .get(roomId) as { id: string; status: string } | undefined;
    if (!room) return null;
    const used = db.prepare("SELECT number FROM bingo_called_numbers WHERE room_id=?")
      .all(room.id) as Array<{ number: number }>;
    if (used.length >= 75) return null;
    const pool = Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !used.some((x) => x.number === n));
    const number = pool[crypto.randomInt(pool.length)];
    const sequence = used.length + 1;
    db.prepare("INSERT INTO bingo_called_numbers (room_id,sequence,number,called_at) VALUES (?,?,?,?)")
      .run(room.id, sequence, number, now());
    audit(actorId, automatic ? "bingo_number_auto_called" : "bingo_number_called", "bingo_room", room.id, { number, sequence, automatic });
    return number;
  }).immediate();
}

function advanceBingoRooms() {
  const db = getDatabase();
  const rooms = db.prepare(`SELECT r.id,r.created_by,MAX(c.called_at) last_called_at
    FROM bingo_rooms r LEFT JOIN bingo_called_numbers c ON c.room_id=r.id
    WHERE r.status='active' GROUP BY r.id`).all() as Array<{id:string;created_by:string;last_called_at:number|null}>;
  for (const room of rooms) {
    if (room.last_called_at !== null && now() - room.last_called_at < 6) continue;
    try { callBingoNumber(room.id, room.created_by, true); }
    catch (error) { console.error("[Games] Automatic Bingo call failed", error); }
  }
}

function hasPattern(
  card: number[],
  called: Set<number>,
  pattern: string,
): boolean {
  const marked = (r: number, c: number) =>
    card[r * 5 + c] === 0 || called.has(card[r * 5 + c]);
  if (pattern === "full_house")
    return card.every((number) => number === 0 || called.has(number));
  if (pattern === "horizontal")
    return Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => marked(r, c)).every(Boolean),
    ).some(Boolean);
  if (pattern === "vertical")
    return Array.from({ length: 5 }, (_, c) =>
      Array.from({ length: 5 }, (_, r) => marked(r, c)).every(Boolean),
    ).some(Boolean);
  return Array.from({ length: 2 }, (_, d) =>
    Array.from({ length: 5 }, (_, i) => marked(i, d ? 4 - i : i)).every(
      Boolean,
    ),
  ).some(Boolean);
}

export function createGamesRouter(requireAuth: Guard, requireAdmin: Guard) {
  const router = Router();
  const settlementTimer = setInterval(() => {
    try {
      finalizeExpiredDraws();
    } catch (error) {
      console.error("[Games] Scheduled draw settlement failed", error);
    }
  }, 15_000);
  settlementTimer.unref();
  const bingoTimer = setInterval(() => {
    try { advanceBingoRooms(); }
    catch (error) { console.error("[Games] Automatic Bingo calls failed", error); }
  }, 3_000);
  bingoTimer.unref();
  router.use(requireAuth);

  router.get("/summary", (req: Request, res: Response) => {
    const user = res.locals.authUser as AuthUser;
    const db = getDatabase();
    finalizeExpiredDraws();
    const wallet = walletBalance(user.id);
    const draws = db
      .prepare(
        `SELECT d.*, COUNT(t.id) ticket_count, wt.ticket_number winner_ticket_number, wu.name winner_name FROM lucky_draws d LEFT JOIN lucky_draw_tickets t ON t.draw_id=d.id LEFT JOIN lucky_draw_tickets wt ON wt.id=d.winner_ticket_id LEFT JOIN users wu ON wu.id=d.winner_user_id GROUP BY d.id ORDER BY d.closes_at`,
      )
      .all() as Draw[];
    const rooms = db
      .prepare(
        `SELECT r.*, COUNT(DISTINCT p.id) player_count, COUNT(DISTINCT c.sequence) called_count,
          (SELECT number FROM bingo_called_numbers lc WHERE lc.room_id=r.id ORDER BY sequence DESC LIMIT 1) last_called,
          (SELECT called_at FROM bingo_called_numbers lc WHERE lc.room_id=r.id ORDER BY sequence DESC LIMIT 1) last_called_at
          FROM bingo_rooms r LEFT JOIN bingo_players p ON p.room_id=r.id LEFT JOIN bingo_called_numbers c ON c.room_id=r.id GROUP BY r.id ORDER BY r.starts_at`,
      )
      .all() as Room[];
    const ledger = db
      .prepare(
        "SELECT * FROM game_wallet_entries WHERE user_id=? ORDER BY created_at DESC LIMIT 12",
      )
      .all(user.id);
    const tickets = db
      .prepare(
        "SELECT t.ticket_number,d.title,d.status,d.id draw_id,t.created_at FROM lucky_draw_tickets t JOIN lucky_draws d ON d.id=t.draw_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 10",
      )
      .all(user.id);
    const cards = db
      .prepare(
        "SELECT p.id,p.room_id,p.card_json,p.joined_at,r.title,r.status,r.pattern,r.winner_user_id FROM bingo_players p JOIN bingo_rooms r ON r.id=p.room_id WHERE p.user_id=? ORDER BY p.joined_at DESC LIMIT 10",
      )
      .all(user.id) as Array<{
      id: string;
      room_id: string;
      card_json: string;
      joined_at: number;
      title: string;
      status: string;
      pattern: string;
      winner_user_id: string | null;
    }>;
    const players = db
      .prepare("SELECT room_id,card_json FROM bingo_players WHERE user_id=?")
      .all(user.id) as Array<{ room_id: string; card_json: string }>;
    const called = db
      .prepare("SELECT room_id,number,sequence FROM bingo_called_numbers ORDER BY sequence")
      .all() as Array<{ room_id: string; number: number }>;
    const calledByRoom = new Map<string, Set<number>>();
    called.forEach((row) => {
      if (!calledByRoom.has(row.room_id))
        calledByRoom.set(row.room_id, new Set());
      calledByRoom.get(row.room_id)!.add(row.number);
    });
    const wins = cards.filter((c) => c.winner_user_id === user.id).length;
    const ticketCount = (
      db
        .prepare(
          "SELECT COUNT(*) count FROM lucky_draw_tickets WHERE user_id=?",
        )
        .get(user.id) as { count: number }
    ).count;
    const cardCount = (
      db
        .prepare("SELECT COUNT(*) count FROM bingo_players WHERE user_id=?")
        .get(user.id) as { count: number }
    ).count;
    const winnings = (
      db
        .prepare(
          "SELECT COALESCE(SUM(amount),0) total FROM game_wallet_entries WHERE user_id=? AND kind='prize'",
        )
        .get(user.id) as { total: number }
    ).total;
    res.json({
      success: true,
      wallet_balance: wallet,
      stats: {
        games_played: ticketCount + cardCount,
        tickets_purchased: ticketCount,
        total_winnings: winnings,
        bingo_wins: wins,
      },
      draws,
      rooms,
      tickets,
      cards: cards.map((card) => ({
        ...card,
        card: JSON.parse(card.card_json),
        called: [...(calledByRoom.get(card.room_id) || [])],
        is_winner: card.winner_user_id === user.id,
      })),
      transactions: ledger,
    });
  });

  router.post("/draws/:drawId/tickets", (req: Request, res: Response) => {
    try {
      const user = res.locals.authUser as AuthUser;
      const db = getDatabase();
      const key = String(req.header("Idempotency-Key") || "").trim();
      if (!key || key.length > 120)
        return res
          .status(400)
          .json({
            success: false,
            message: "A valid Idempotency-Key header is required",
          });
      const entryId = crypto
        .createHash("sha256")
        .update(`${user.id}:${req.params.drawId}:${key}`)
        .digest("hex");
      const prior = db
        .prepare("SELECT ticket_number FROM lucky_draw_tickets WHERE id=?")
        .get(entryId) as { ticket_number: string } | undefined;
      if (prior)
        return res.json({
          success: true,
          ticket_number: prior.ticket_number,
          idempotent: true,
          wallet_balance: walletBalance(user.id),
        });
      const result = db
        .transaction(() => {
          const existing = db
            .prepare("SELECT ticket_number FROM lucky_draw_tickets WHERE id=?")
            .get(entryId) as { ticket_number: string } | undefined;
          if (existing)
            return { ticket: existing.ticket_number, idempotent: true };
          const draw = db
            .prepare("SELECT * FROM lucky_draws WHERE id=?")
            .get(req.params.drawId) as Draw | undefined;
          if (
            !draw ||
            draw.status !== "active" ||
            now() < draw.starts_at ||
            now() >= draw.closes_at
          )
            throw Object.assign(
              new Error("This draw is not open for entries"),
              { status: 409 },
            );
          const count = (
            db
              .prepare(
                "SELECT COUNT(*) count FROM lucky_draw_tickets WHERE draw_id=?",
              )
              .get(draw.id) as { count: number }
          ).count;
          if (count >= draw.max_tickets)
            throw Object.assign(new Error("All tickets have been sold"), {
              status: 409,
            });
          charge(
            user.id,
            draw.entry_fee,
            "draw_entry",
            `draw_entry:${entryId}`,
            `Ticket for ${draw.title}`,
          );
          const ticket = `AP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
          db.prepare(
            "INSERT INTO lucky_draw_tickets (id,draw_id,user_id,ticket_number,created_at) VALUES (?,?,?,?,?)",
          ).run(entryId, draw.id, user.id, ticket, now());
          audit(user.id, "ticket_purchased", "lucky_draw", draw.id, {
            ticket,
            fee: draw.entry_fee,
          });
          return { ticket, idempotent: false };
        })
        .immediate();
      res
        .status(result.idempotent ? 200 : 201)
        .json({
          success: true,
          ticket_number: result.ticket,
          idempotent: result.idempotent,
          wallet_balance: walletBalance(user.id),
        });
    } catch (error: any) {
      res
        .status(error.status || 400)
        .json({ success: false, message: error.message });
    }
  });

  router.post("/bingo/rooms/:roomId/join", (req: Request, res: Response) => {
    try {
      const user = res.locals.authUser as AuthUser;
      const db = getDatabase();
      const key = String(req.header("Idempotency-Key") || "").trim();
      if (!key || key.length > 120)
        return res
          .status(400)
          .json({
            success: false,
            message: "A valid Idempotency-Key header is required",
          });
      const player = db
        .prepare(
          "SELECT id,card_json FROM bingo_players WHERE room_id=? AND user_id=?",
        )
        .get(req.params.roomId, user.id) as
        | { id: string; card_json: string }
        | undefined;
      if (player)
        return res.json({
          success: true,
          card: JSON.parse(player.card_json),
          idempotent: true,
          wallet_balance: walletBalance(user.id),
        });
      const card = db
        .transaction(() => {
          const existing = db
            .prepare(
              "SELECT card_json FROM bingo_players WHERE room_id=? AND user_id=?",
            )
            .get(req.params.roomId, user.id) as
            | { card_json: string }
            | undefined;
          if (existing)
            return {
              numbers: JSON.parse(existing.card_json) as number[],
              idempotent: true,
            };
          const room = db
            .prepare("SELECT * FROM bingo_rooms WHERE id=?")
            .get(req.params.roomId) as Room | undefined;
          if (!room || room.status !== "waiting" || now() < room.starts_at)
            throw Object.assign(
              new Error("This Bingo room is not accepting players"),
              { status: 409 },
            );
          const reference = `bingo_entry:${crypto.createHash("sha256").update(`${user.id}:${req.params.roomId}:${key}`).digest("hex")}`;
          charge(
            user.id,
            room.entry_fee,
            "bingo_entry",
            reference,
            `Entry for ${room.title}`,
          );
          const numbers = makeCard();
          db.prepare(
            "INSERT INTO bingo_players (id,room_id,user_id,card_json,joined_at) VALUES (?,?,?,?,?)",
          ).run(id("bp"), room.id, user.id, JSON.stringify(numbers), now());
          audit(user.id, "bingo_joined", "bingo_room", room.id, {
            fee: room.entry_fee,
          });
          return { numbers, idempotent: false };
        })
        .immediate();
      res
        .status(card.idempotent ? 200 : 201)
        .json({
          success: true,
          card: card.numbers,
          idempotent: card.idempotent,
          wallet_balance: walletBalance(user.id),
        });
    } catch (error: any) {
      res
        .status(error.status || 400)
        .json({ success: false, message: error.message });
    }
  });

  router.post("/bingo/rooms/:roomId/claim", (req: Request, res: Response) => {
    try {
      const user = res.locals.authUser as AuthUser;
      const db = getDatabase();
      const winner = db
        .transaction(() => {
          const room = db
            .prepare("SELECT * FROM bingo_rooms WHERE id=?")
            .get(req.params.roomId) as Room | undefined;
          if (!room || room.status !== "active")
            throw Object.assign(new Error("This Bingo game is not active"), {
              status: 409,
            });
          const player = db
            .prepare(
              "SELECT * FROM bingo_players WHERE room_id=? AND user_id=?",
            )
            .get(room.id, user.id) as { card_json: string } | undefined;
          if (!player)
            throw Object.assign(
              new Error("Join this room before claiming Bingo"),
              { status: 403 },
            );
          const called = new Set(
            (
              db
                .prepare(
                  "SELECT number FROM bingo_called_numbers WHERE room_id=?",
                )
                .all(room.id) as Array<{ number: number }>
            ).map((x) => x.number),
          );
          if (!hasPattern(JSON.parse(player.card_json), called, room.pattern))
            throw Object.assign(
              new Error("Your card does not match the winning pattern yet"),
              { status: 422 },
            );
          const timestamp = now();
          const updated = db
            .prepare(
              "UPDATE bingo_rooms SET status='completed',winner_user_id=?,finalized_at=? WHERE id=? AND status='active'",
            )
            .run(user.id, timestamp, room.id);
          if (!updated.changes)
            throw Object.assign(
              new Error("Another player has already won this game"),
              { status: 409 },
            );
          const ref = `bingo_prize:${room.id}`;
          if (room.prize_amount > 0)
            recordMovement(
              user.id,
              room.prize_amount,
              ref,
              "prize",
              `Bingo prize: ${room.title}`,
            );
          audit(user.id, "bingo_won", "bingo_room", room.id, {
            prize: room.prize_amount,
            pattern: room.pattern,
          });
          return room.prize_amount;
        })
        .immediate();
      res.json({
        success: true,
        prize: winner,
        wallet_balance: walletBalance(user.id),
      });
    } catch (error: any) {
      res
        .status(error.status || 400)
        .json({ success: false, message: error.message });
    }
  });

  router.post("/admin/draws", requireAdmin, (req: Request, res: Response) => {
    try {
      const actor = res.locals.authUser as AuthUser;
      const {
        title,
        description,
        entry_fee,
        prize_amount,
        max_tickets,
        starts_at,
        closes_at,
      } = req.body;
      if (
        typeof title !== "string" ||
        !title.trim() ||
        !Number.isSafeInteger(entry_fee) ||
        entry_fee < 1 ||
        !Number.isSafeInteger(prize_amount) ||
        prize_amount < 0 ||
        !Number.isSafeInteger(max_tickets) ||
        max_tickets < 1 ||
        !Number.isSafeInteger(starts_at) ||
        !Number.isSafeInteger(closes_at) ||
        closes_at <= starts_at
      )
        return res
          .status(400)
          .json({
            success: false,
            message: "Provide valid draw details and timestamps",
          });
      const drawId = id("draw");
      getDatabase()
        .prepare(
          "INSERT INTO lucky_draws (id,title,description,entry_fee,prize_amount,max_tickets,starts_at,closes_at,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,? ,?,?,?)",
        )
        .run(
          drawId,
          title.trim(),
          String(description || ""),
          entry_fee,
          prize_amount,
          max_tickets,
          starts_at,
          closes_at,
          starts_at <= now() ? "active" : "upcoming",
          actor.id,
          now(),
        );
      audit(actor.id, "draw_created", "lucky_draw", drawId, req.body);
      res.status(201).json({ success: true, id: drawId });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message });
    }
  });

  router.post(
    "/admin/draws/:drawId/finalize",
    requireAdmin,
    (req: Request, res: Response) => {
      try {
        const actor = res.locals.authUser as AuthUser;
        const db = getDatabase();
        const result = db
          .transaction(() => {
            const draw = db
              .prepare("SELECT * FROM lucky_draws WHERE id=?")
              .get(req.params.drawId) as Draw | undefined;
            if (
              !draw ||
              !["active", "closed"].includes(draw.status) ||
              now() < draw.closes_at
            )
              throw Object.assign(
                new Error("Draw must be closed before finalizing"),
                { status: 409 },
              );
            const tickets = db
              .prepare(
                "SELECT id,user_id,ticket_number FROM lucky_draw_tickets WHERE draw_id=?",
              )
              .all(draw.id) as Array<{
              id: string;
              user_id: string;
              ticket_number: string;
            }>;
            if (!tickets.length)
              throw Object.assign(
                new Error("Cannot finalize a draw with no tickets"),
                { status: 409 },
              );
            const winner = tickets[crypto.randomInt(tickets.length)];
            const timestamp = now();
            db.prepare(
              "UPDATE lucky_draws SET status='completed',winner_user_id=?,winner_ticket_id=?,finalized_at=? WHERE id=? AND status IN ('active','closed')",
            ).run(winner.user_id, winner.id, timestamp, draw.id);
            if (draw.prize_amount > 0)
              recordMovement(
                winner.user_id,
                draw.prize_amount,
                `draw_prize:${draw.id}`,
                "prize",
                `Lucky Draw prize: ${draw.title}`,
              );
            audit(actor.id, "draw_finalized", "lucky_draw", draw.id, {
              winner_ticket: winner.ticket_number,
              winner_user_id: winner.user_id,
              prize: draw.prize_amount,
              ticket_count: tickets.length,
            });
            return { ticket: winner.ticket_number, prize: draw.prize_amount };
          })
          .immediate();
        res.json({ success: true, ...result });
      } catch (error: any) {
        res
          .status(error.status || 400)
          .json({ success: false, message: error.message });
      }
    },
  );

  router.post(
    "/admin/draws/:drawId/status",
    requireAdmin,
    (req: Request, res: Response) => {
      const actor = res.locals.authUser as AuthUser;
      const status = req.body.status;
      if (!["active", "paused", "closed"].includes(status))
        return res
          .status(400)
          .json({ success: false, message: "Invalid draw status" });
      const result = getDatabase()
        .prepare(
          "UPDATE lucky_draws SET status=?,closes_at=CASE WHEN ?='closed' THEN MIN(closes_at,?) ELSE closes_at END WHERE id=? AND status IN ('upcoming','active','paused','closed')",
        )
        .run(status, status, now(), req.params.drawId);
      if (!result.changes)
        return res
          .status(404)
          .json({
            success: false,
            message: "Draw not found or already finalized",
          });
      audit(actor.id, "draw_status_changed", "lucky_draw", req.params.drawId, {
        status,
      });
      res.json({ success: true });
    },
  );

  router.post(
    "/admin/bingo/rooms",
    requireAdmin,
    (req: Request, res: Response) => {
      const actor = res.locals.authUser as AuthUser;
      const { title, entry_fee, prize_amount, pattern, starts_at } = req.body;
      if (
        typeof title !== "string" ||
        !title.trim() ||
        !Number.isSafeInteger(entry_fee) ||
        entry_fee < 1 ||
        !Number.isSafeInteger(prize_amount) ||
        prize_amount < 0 ||
        !["horizontal", "vertical", "diagonal", "full_house"].includes(
          pattern,
        ) ||
        !Number.isSafeInteger(starts_at)
      )
        return res
          .status(400)
          .json({
            success: false,
            message: "Provide valid Bingo room details",
          });
      const roomId = id("room");
      getDatabase()
        .prepare(
          "INSERT INTO bingo_rooms (id,title,entry_fee,prize_amount,pattern,status,starts_at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        )
        .run(
          roomId,
          title.trim(),
          entry_fee,
          prize_amount,
          pattern,
          "waiting",
          starts_at,
          actor.id,
          now(),
        );
      audit(actor.id, "bingo_room_created", "bingo_room", roomId, req.body);
      res.status(201).json({ success: true, id: roomId });
    },
  );

  router.post(
    "/admin/bingo/rooms/:roomId/start",
    requireAdmin,
    (req: Request, res: Response) => {
      const actor = res.locals.authUser as AuthUser;
      const db = getDatabase();
      const room = db
        .prepare(
          "SELECT starts_at FROM bingo_rooms WHERE id=? AND status='waiting'",
        )
        .get(req.params.roomId) as { starts_at: number } | undefined;
      if (!room)
        return res
          .status(404)
          .json({ success: false, message: "Waiting Bingo room not found" });
      if (room.starts_at > now())
        return res
          .status(409)
          .json({
            success: false,
            message: "This Bingo room is scheduled to start later",
          });
      const result = db
        .prepare(
          "UPDATE bingo_rooms SET status='active' WHERE id=? AND status='waiting'",
        )
        .run(req.params.roomId);
      if (!result.changes)
        return res
          .status(409)
          .json({ success: false, message: "Bingo room could not be started" });
      audit(
        actor.id,
        "bingo_room_started",
        "bingo_room",
        req.params.roomId,
        {},
      );
      res.json({ success: true });
    },
  );

  router.post(
    "/admin/bingo/rooms/:roomId/call",
    requireAdmin,
    (req: Request, res: Response) => {
      try {
        const actor = res.locals.authUser as AuthUser;
        const db = getDatabase();
        const number = db
          .transaction(() => {
            const room = db
              .prepare(
                "SELECT id,status FROM bingo_rooms WHERE id=? AND status='active'",
              )
              .get(req.params.roomId) as
              | { id: string; status: string }
              | undefined;
            if (!room)
              throw Object.assign(new Error("Active Bingo room not found"), {
                status: 404,
              });
            const next = callBingoNumber(room.id, actor.id);
            if (next === null) throw Object.assign(new Error("Active Bingo room not found or all numbers have been called"), { status: 409 });
            return next;
          })
          .immediate();
        res.json({ success: true, number });
      } catch (error: any) {
        res
          .status(error.status || 400)
          .json({ success: false, message: error.message });
      }
    },
  );

  return router;
}
