import { beforeEach, describe, expect, it } from "vitest";
import type { Server, Socket } from "socket.io";
import { RoomManager } from "./rooms";
import { NIGHT_CATEGORIES } from "../lib/nightQuestions";
import { QUIZ_QUESTIONS } from "../lib/quizQuestions";
import { WEREWOLF_CATEGORIES } from "../lib/werewolfQuestions";
import type {
  ClientToServerEvents,
  PrivateRoleInfo,
  RoomState,
  ServerToClientEvents,
} from "../lib/types";

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

function createFakeIo() {
  const states = new Map<string, RoomState>();
  const io = {
    to: (room: string) => ({
      emit: (_event: "state", state: RoomState) => {
        states.set(room, state);
      },
    }),
  } as unknown as Server<ClientToServerEvents, ServerToClientEvents>;
  return { io, states };
}

function createFakeSocket(id: string): AppSocket & { _roles: PrivateRoleInfo[] } {
  const roles: PrivateRoleInfo[] = [];
  return {
    id,
    data: {},
    join: () => {},
    emit: (_event: string, payload?: unknown) => {
      if (_event === "role" && payload !== null && payload !== undefined) {
        roles.push(payload as PrivateRoleInfo);
      }
    },
    _roles: roles,
  } as unknown as AppSocket & { _roles: PrivateRoleInfo[] };
}

function join(manager: RoomManager, socket: AppSocket, roomId: string, nickname: string, hostToken?: string) {
  let result: { ok: true; playerId: string; isHost: boolean } | { ok: false; message: string } | undefined;
  manager.handleJoin(socket, { roomId, nickname, hostToken }, (res) => {
    result = res;
  });
  if (!result?.ok) throw new Error("join failed in test setup");
  return result;
}

describe("RoomManager - streak mode (一致するまで終われまテン)", () => {
  let manager: RoomManager;
  let states: Map<string, RoomState>;
  let roomId: string;
  let hostToken: string;
  let host: AppSocket;
  let guest: AppSocket;

  beforeEach(() => {
    const fake = createFakeIo();
    manager = new RoomManager(fake.io);
    states = fake.states;

    const created = manager.createRoom();
    roomId = created.roomId;
    hostToken = created.hostToken;

    host = createFakeSocket("host-socket");
    guest = createFakeSocket("guest-socket");
    join(manager, host, roomId, "ホスト", hostToken);
    join(manager, guest, roomId, "ゲスト");
  });

  function currentState(): RoomState {
    const state = states.get(roomId);
    if (!state) throw new Error("room state missing");
    return state;
  }

  it("defaults new rooms to streak mode", () => {
    expect(currentState().settings.mode).toBe("streak");
  });

  it("increments the streak when every player's normalized answer matches", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "  ﾎﾞﾀﾝ  " });
    manager.handleSubmit(guest, { text: "ボタン" });

    const state = currentState();
    expect(state.phase).toBe("reveal");
    expect(state.lastResult).toEqual({ matched: true, forced: false, milestone: false });
    expect(state.streak).toBe(1);
  });

  it("resets the streak to 0 when answers don't match", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(guest, { text: "猫" });

    const state = currentState();
    expect(state.lastResult?.matched).toBe(false);
    expect(state.streak).toBe(0);
  });

  it("allows a player to modify their answer before all players have answered", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    // guest hasn't answered yet, so phase is still answering
    expect(currentState().phase).toBe("answering");

    // host updates answer to "猫"
    manager.handleSubmit(host, { text: "猫" });
    expect(currentState().phase).toBe("answering");

    // guest answers "猫"
    manager.handleSubmit(guest, { text: "猫" });

    // Now all answered, and both answers match "猫"
    const state = currentState();
    expect(state.phase).toBe("reveal");
    expect(state.lastResult?.matched).toBe(true);
    expect(state.players.find((p) => p.id === "host-socket")?.answer).toBe("猫");
  });

  it("lets the host force a match after a mismatch", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(guest, { text: "猫" });

    manager.handleForceMatch(host);

    const state = currentState();
    expect(state.lastResult).toEqual({ matched: true, forced: true, milestone: false });
    expect(state.streak).toBe(1);
  });

  it("ignores force_match from a non-host player", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(guest, { text: "猫" });

    manager.handleForceMatch(guest);

    expect(currentState().streak).toBe(0);
  });

  function playMismatchedRounds(count: number): string[] {
    const asked: string[] = [];
    for (let i = 0; i < count; i++) {
      if (currentState().phase === "reveal") manager.handleAdvance(host);
      asked.push(currentState().currentQuestion!);
      manager.handleSubmit(host, { text: "犬" });
      manager.handleSubmit(guest, { text: "猫" });
    }
    return asked;
  }

  it("does not repeat a question until every question in the pool has been asked", () => {
    manager.handleUpdateSettings(host, { categoryIds: ["http-status"] });
    manager.handleStart(host);
    const poolSize = currentState().totalQuestions;

    const asked = playMismatchedRounds(poolSize);
    expect(new Set(asked).size).toBe(poolSize);

    // 一巡した後も直前と同じ問題は続かない
    const next = playMismatchedRounds(1);
    expect(next[0]).not.toBe(asked[asked.length - 1]);
  });

  it("prefers questions not yet asked in this room after a restart", () => {
    manager.handleUpdateSettings(host, { categoryIds: ["http-status"] });
    manager.handleStart(host);
    const firstGame = playMismatchedRounds(3);

    manager.handleRestart(host);
    manager.handleStart(host);
    const secondGame = playMismatchedRounds(3);

    expect(secondGame.filter((q) => firstGame.includes(q))).toEqual([]);
  });

  it("clears the room after reaching the goal streak", () => {
    manager.handleStart(host);
    for (let i = 0; i < 10; i++) {
      manager.handleSubmit(host, { text: "いっしょ" });
      manager.handleSubmit(guest, { text: "いっしょ" });
      const state = currentState();
      if (state.phase === "cleared") break;
      manager.handleAdvance(host);
    }

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.streak).toBeGreaterThanOrEqual(state.goal);
  });
});

describe("RoomManager - quiz mode (クイズモード)", () => {
  let manager: RoomManager;
  let states: Map<string, RoomState>;
  let roomId: string;
  let hostToken: string;
  let host: AppSocket;
  let guest: AppSocket;

  beforeEach(() => {
    const fake = createFakeIo();
    manager = new RoomManager(fake.io);
    states = fake.states;

    const created = manager.createRoom();
    roomId = created.roomId;
    hostToken = created.hostToken;

    host = createFakeSocket("host-socket");
    guest = createFakeSocket("guest-socket");
    join(manager, host, roomId, "ホスト", hostToken);
    join(manager, guest, roomId, "ゲスト");

    manager.handleUpdateSettings(host, { mode: "quiz", quizChapterIds: ["wit"] });
  });

  function currentState(): RoomState {
    const state = states.get(roomId);
    if (!state) throw new Error("room state missing");
    return state;
  }

  it("switches the room into quiz mode and exposes the selected chapter", () => {
    const state = currentState();
    expect(state.settings.mode).toBe("quiz");
    expect(state.settings.quizChapterIds).toEqual(["wit"]);
  });

  it("builds a question pool limited to the selected chapter", () => {
    manager.handleStart(host);
    expect(currentState().totalQuestions).toBe(20);
    expect(currentState().phase).toBe("answering");
  });

  it("scores correct and incorrect answers independently per player", () => {
    manager.handleStart(host);
    const questionText = currentState().currentQuestion;
    const question = QUIZ_QUESTIONS.find((q) => q.question === questionText);
    expect(question).toBeTruthy();

    manager.handleSubmit(host, { text: question!.answer });
    manager.handleSubmit(guest, { text: "ぜんぜん違う答え" });

    const state = currentState();
    expect(state.phase).toBe("reveal");
    const hostPlayer = state.players.find((p) => p.id === "host-socket")!;
    const guestPlayer = state.players.find((p) => p.id === "guest-socket")!;
    expect(hostPlayer.isCorrect).toBe(true);
    expect(hostPlayer.score).toBe(1);
    expect(guestPlayer.isCorrect).toBe(false);
    expect(guestPlayer.score).toBe(0);
    expect(state.correctAnswerText).toBe(question!.answer);
  });

  it("lets the host manually toggle a player's correctness and adjust their score", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "全然違う" });
    manager.handleSubmit(guest, { text: "全然違う" });

    expect(currentState().players.find((p) => p.id === "host-socket")?.score).toBe(0);

    manager.handleToggleCorrect(host, { playerId: "host-socket" });

    const state = currentState();
    const hostPlayer = state.players.find((p) => p.id === "host-socket")!;
    expect(hostPlayer.isCorrect).toBe(true);
    expect(hostPlayer.score).toBe(1);

    // toggling again reverts the score
    manager.handleToggleCorrect(host, { playerId: "host-socket" });
    expect(currentState().players.find((p) => p.id === "host-socket")?.score).toBe(0);
  });

  it("ignores force_match in quiz mode (streak-only action)", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "違う" });
    manager.handleSubmit(guest, { text: "違う" });

    manager.handleForceMatch(host);

    expect(currentState().streak).toBe(0);
    expect(currentState().phase).toBe("reveal");
  });

  it("moves to the cleared phase with a ranking after the last question", () => {
    manager.handleStart(host);

    for (let i = 0; i < 20; i++) {
      manager.handleSubmit(host, { text: "correct-ish" });
      manager.handleSubmit(guest, { text: "correct-ish" });
      const state = currentState();
      if (state.phase === "cleared") break;
      manager.handleAdvance(host);
    }

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.questionNumber).toBe(20);
  });

  it("never repeats a question within a game and prefers unasked ones after a restart", () => {
    manager.handleStart(host);
    const firstGame: string[] = [];
    for (let i = 0; i < 10; i++) {
      if (i > 0) manager.handleAdvance(host);
      firstGame.push(currentState().currentQuestion!);
      manager.handleSubmit(host, { text: "x" });
      manager.handleSubmit(guest, { text: "x" });
    }
    expect(new Set(firstGame).size).toBe(10);

    manager.handleRestart(host);
    manager.handleStart(host);
    const secondGame: string[] = [];
    for (let i = 0; i < 10; i++) {
      if (i > 0) manager.handleAdvance(host);
      secondGame.push(currentState().currentQuestion!);
      manager.handleSubmit(host, { text: "x" });
      manager.handleSubmit(guest, { text: "x" });
    }
    expect(secondGame.filter((q) => firstGame.includes(q))).toEqual([]);
  });

  it("keeps per-question answers hidden from other players until reveal", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "回答" });

    const state = currentState();
    expect(state.phase).toBe("answering");
    const hostPlayer = state.players.find((p) => p.id === "host-socket")!;
    expect(hostPlayer.hasAnswered).toBe(true);
    expect(hostPlayer.answer).toBeNull();
    expect(hostPlayer.isCorrect).toBeNull();
  });
});

describe("RoomManager - night mode (深夜モード)", () => {
  let manager: RoomManager;
  let states: Map<string, RoomState>;
  let roomId: string;
  let host: AppSocket;
  let guest: AppSocket;

  beforeEach(() => {
    const fake = createFakeIo();
    manager = new RoomManager(fake.io);
    states = fake.states;

    const created = manager.createRoom();
    roomId = created.roomId;

    host = createFakeSocket("host-socket");
    guest = createFakeSocket("guest-socket");
    join(manager, host, roomId, "ホスト", created.hostToken);
    join(manager, guest, roomId, "ゲスト");

    manager.handleUpdateSettings(host, { mode: "night", nightCategoryIds: ["night-love"] });
  });

  function currentState(): RoomState {
    const state = states.get(roomId);
    if (!state) throw new Error("room state missing");
    return state;
  }

  it("asks only questions from the selected night categories", () => {
    const loveQuestions = NIGHT_CATEGORIES.find((c) => c.id === "night-love")!.questions;
    manager.handleStart(host);
    expect(currentState().totalQuestions).toBe(loveQuestions.length);
    expect(loveQuestions).toContain(currentState().currentQuestion);
  });

  it("plays like streak mode: matching answers extend the streak and host can force a match", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "海" });
    manager.handleSubmit(guest, { text: "うみ" });
    expect(currentState().streak).toBe(0);

    manager.handleForceMatch(host);
    expect(currentState().streak).toBe(1);

    manager.handleAdvance(host);
    manager.handleSubmit(host, { text: "海" });
    manager.handleSubmit(guest, { text: "海" });
    expect(currentState().lastResult?.matched).toBe(true);
    expect(currentState().streak).toBe(2);
  });

  it("leaves the R18 category unselected until the host opts in", () => {
    const fake = createFakeIo();
    const freshManager = new RoomManager(fake.io);
    const created = freshManager.createRoom();
    join(freshManager, createFakeSocket("h"), created.roomId, "ホスト", created.hostToken);
    const ids = fake.states.get(created.roomId)!.settings.nightCategoryIds;
    expect(ids).not.toContain("night-r18");
    expect(ids.length).toBeGreaterThan(0);

    manager.handleUpdateSettings(host, { nightCategoryIds: ["night-r18"] });
    manager.handleStart(host);
    const r18Questions = NIGHT_CATEGORIES.find((c) => c.id === "night-r18")!.questions;
    expect(r18Questions).toContain(currentState().currentQuestion);
  });

  it("ignores unknown night category ids", () => {
    manager.handleUpdateSettings(host, { nightCategoryIds: ["not-a-category"] });
    expect(currentState().settings.nightCategoryIds).toEqual(["night-love"]);
  });
});

describe("RoomManager - werewolf mode (一致人狼モード)", () => {
  let manager: RoomManager;
  let states: Map<string, RoomState>;
  let roomId: string;
  let hostToken: string;
  let host: ReturnType<typeof createFakeSocket>;
  let p2: ReturnType<typeof createFakeSocket>;
  let p3: ReturnType<typeof createFakeSocket>;

  beforeEach(() => {
    const fake = createFakeIo();
    manager = new RoomManager(fake.io);
    states = fake.states;

    const created = manager.createRoom();
    roomId = created.roomId;
    hostToken = created.hostToken;

    host = createFakeSocket("host-socket");
    p2 = createFakeSocket("p2-socket");
    p3 = createFakeSocket("p3-socket");
    join(manager, host, roomId, "ホスト", hostToken);
    join(manager, p2, roomId, "プレイヤー2");
    join(manager, p3, roomId, "プレイヤー3");

    manager.handleUpdateSettings(host, {
      mode: "werewolf",
      werewolfCategoryIds: ["ww-daily"],
      werewolfMaxRounds: 3,
      werewolfMatchGoal: 2,
      werewolfWolfCount: 1,
    });
  });

  function currentState(): RoomState {
    const state = states.get(roomId);
    if (!state) throw new Error("room state missing");
    return state;
  }

  it("refuses to start with fewer than 3 players", () => {
    const fake = createFakeIo();
    const mgr = new RoomManager(fake.io);
    const created = mgr.createRoom();
    const h = createFakeSocket("h");
    const g = createFakeSocket("g");
    join(mgr, h, created.roomId, "ホスト", created.hostToken);
    join(mgr, g, created.roomId, "ゲスト");
    mgr.handleUpdateSettings(h, { mode: "werewolf" });
    mgr.handleStart(h);
    expect(fake.states.get(created.roomId)!.phase).toBe("lobby");
  });

  it("assigns roles to all players on game start", () => {
    manager.handleStart(host);

    const allRoles = [host, p2, p3].map((s) => s._roles[s._roles.length - 1]);
    expect(allRoles.every((r) => r !== undefined)).toBe(true);
    const wolves = allRoles.filter((r) => r.role === "werewolf");
    const villagers = allRoles.filter((r) => r.role === "villager");
    expect(wolves).toHaveLength(1);
    expect(villagers).toHaveLength(2);
  });

  it("asks questions from the selected werewolf categories", () => {
    const dailyQuestions = WEREWOLF_CATEGORIES.find((c) => c.id === "ww-daily")!.questions;
    manager.handleStart(host);
    expect(dailyQuestions).toContain(currentState().currentQuestion);
  });

  it("tracks match count correctly when answers match", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "犬" });
    manager.handleSubmit(p3, { text: "犬" });

    const state = currentState();
    expect(state.phase).toBe("reveal");
    expect(state.lastResult?.matched).toBe(true);
    expect(state.werewolf?.matchCount).toBe(1);
  });

  it("does not increment match count on mismatch", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });

    const state = currentState();
    expect(state.lastResult?.matched).toBe(false);
    expect(state.werewolf?.matchCount).toBe(0);
  });

  it("declares villager victory when match goal is reached", () => {
    manager.handleStart(host);

    // round 1: match
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "犬" });
    manager.handleSubmit(p3, { text: "犬" });
    expect(currentState().werewolf?.matchCount).toBe(1);
    manager.handleAdvance(host);

    // round 2: match → goal reached (goal is 2)
    manager.handleSubmit(host, { text: "猫" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "猫" });

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.werewolf?.winner).toBe("villager");
    expect(state.werewolf?.winReason).toBe("matched");
  });

  it("allows force_match and counts it toward the werewolf match goal", () => {
    manager.handleStart(host);

    // mismatch
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });
    expect(currentState().werewolf?.matchCount).toBe(0);

    // force it
    manager.handleForceMatch(host);
    expect(currentState().werewolf?.matchCount).toBe(1);
    expect(currentState().lastResult?.forced).toBe(true);
  });

  it("transitions to voting phase when host triggers start_vote", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });

    manager.handleStartVote(host);

    const state = currentState();
    expect(state.phase).toBe("voting");
    expect(state.werewolf?.votedPlayerIds).toEqual([]);
  });

  it("auto-advances to voting when all rounds are exhausted via advance", () => {
    manager.handleStart(host);

    for (let r = 0; r < 3; r++) {
      manager.handleSubmit(host, { text: "犬" });
      manager.handleSubmit(p2, { text: "猫" });
      manager.handleSubmit(p3, { text: "犬" });
      if (r < 2) manager.handleAdvance(host);
    }
    // last round done, advance should go to voting
    manager.handleAdvance(host);
    expect(currentState().phase).toBe("voting");
  });

  it("declares villager win when the wolf is correctly voted out", () => {
    manager.handleStart(host);

    // find who the wolf is
    const allRoles = [host, p2, p3].map((s) => ({
      socket: s,
      role: s._roles[s._roles.length - 1],
    }));
    const wolfSocket = allRoles.find((r) => r.role.role === "werewolf")!.socket;
    const wolfId = wolfSocket.id;

    // play one round
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });

    // go to voting
    manager.handleStartVote(host);
    expect(currentState().phase).toBe("voting");

    // everyone votes for the wolf
    for (const s of [host, p2, p3]) {
      if (s.id !== wolfId) {
        manager.handleSubmitVote(s as AppSocket, { targetPlayerId: wolfId });
      } else {
        // wolf votes for someone else
        const otherId = [host, p2, p3].find((x) => x.id !== wolfId)!.id;
        manager.handleSubmitVote(s as AppSocket, { targetPlayerId: otherId });
      }
    }

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.werewolf?.winner).toBe("villager");
    expect(state.werewolf?.winReason).toBe("wolf_caught");
    expect(state.werewolf?.executedPlayerId).toBe(wolfId);
    expect(state.werewolf?.wolfPlayerIds).toContain(wolfId);
  });

  it("declares werewolf win when the vote is a tie", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });

    manager.handleStartVote(host);

    // create a tie: each votes for a different person (3 players → 3-way split)
    manager.handleSubmitVote(host, { targetPlayerId: "p2-socket" });
    manager.handleSubmitVote(p2 as AppSocket, { targetPlayerId: "p3-socket" });
    manager.handleSubmitVote(p3 as AppSocket, { targetPlayerId: "host-socket" });

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.werewolf?.winner).toBe("werewolf");
    expect(state.werewolf?.winReason).toBe("wolf_escaped");
    expect(state.werewolf?.executedPlayerId).toBeNull();
  });

  it("allows host to close vote early", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "犬" });
    manager.handleStartVote(host);

    // only 2 out of 3 vote
    manager.handleSubmitVote(host, { targetPlayerId: "p2-socket" });
    manager.handleSubmitVote(p2 as AppSocket, { targetPlayerId: "p2-socket" });

    // host closes
    manager.handleCloseVote(host);

    const state = currentState();
    expect(state.phase).toBe("cleared");
    // p2 got 2 votes, should be executed
    expect(state.werewolf?.executedPlayerId).toBe("p2-socket");
  });

  it("hides wolf identities until game is over", () => {
    manager.handleStart(host);

    const state = currentState();
    expect(state.werewolf?.wolfPlayerIds).toEqual([]);
    expect(state.werewolf?.wolfNames).toEqual([]);
  });

  it("reveals wolf identities when game ends", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "犬" });
    manager.handleSubmit(p3, { text: "犬" });
    manager.handleAdvance(host);
    manager.handleSubmit(host, { text: "猫" });
    manager.handleSubmit(p2, { text: "猫" });
    manager.handleSubmit(p3, { text: "猫" });

    // game cleared by reaching match goal
    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.werewolf?.wolfPlayerIds.length).toBeGreaterThan(0);
    expect(state.werewolf?.wolfNames.length).toBeGreaterThan(0);
  });

  it("declares villager win if wolf disconnects mid-game", () => {
    manager.handleStart(host);

    const allRoles = [host, p2, p3].map((s) => ({
      socket: s,
      role: s._roles[s._roles.length - 1],
    }));
    const wolfSocket = allRoles.find((r) => r.role.role === "werewolf")!.socket;

    manager.handleDisconnect(wolfSocket as AppSocket);

    const state = currentState();
    expect(state.phase).toBe("cleared");
    expect(state.werewolf?.winner).toBe("villager");
    expect(state.werewolf?.winReason).toBe("wolf_left");
  });

  it("clears roles on restart", () => {
    manager.handleStart(host);
    expect(host._roles.length).toBeGreaterThan(0);

    manager.handleRestart(host);

    const state = currentState();
    expect(state.phase).toBe("lobby");
    // mode is still werewolf so werewolf state is present but reset
    expect(state.werewolf?.matchCount).toBe(0);
    expect(state.werewolf?.winner).toBeNull();
    expect(state.werewolf?.wolfPlayerIds).toEqual([]);
  });

  it("prevents self-voting", () => {
    manager.handleStart(host);
    manager.handleSubmit(host, { text: "犬" });
    manager.handleSubmit(p2, { text: "犬" });
    manager.handleSubmit(p3, { text: "犬" });
    manager.handleStartVote(host);

    manager.handleSubmitVote(host, { targetPlayerId: "host-socket" });
    expect(currentState().werewolf?.votedPlayerIds).toEqual([]);
  });

  it("exposes werewolf settings in room state", () => {
    const state = currentState();
    expect(state.settings.werewolfMaxRounds).toBe(3);
    expect(state.settings.werewolfMatchGoal).toBe(2);
    expect(state.settings.werewolfWolfCount).toBe(1);
    expect(state.availableWerewolfCategories.length).toBeGreaterThan(0);
  });
});
