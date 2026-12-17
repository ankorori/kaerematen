"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { getSocket } from "@/lib/useSocket";
import type { GameMode, PrivateRoleInfo, RoomState } from "@/lib/types";
import {
  ANSWER_DURATION_CHOICES_SEC,
  WEREWOLF_MIN_PLAYERS,
  WEREWOLF_ROUND_CHOICES,
  WEREWOLF_WOLF_COUNT_CHOICES,
} from "@/lib/settings";
import { playMatchSound, playMismatchSound, unlockAudio } from "@/lib/sound";
import Confetti from "@/app/components/Confetti";
import Dismay from "@/app/components/Dismay";
import StreakBurst from "@/app/components/StreakBurst";
import WerewolfResult from "@/app/components/WerewolfResult";

export default function PlayPage() {
  const params = useParams<{ roomId: string }>();
  const searchParams = useSearchParams();
  const hostToken = searchParams.get("host") ?? undefined;
  const roomId = (params.roomId ?? "").toString().toUpperCase();

  const [nickname, setNickname] = useState("");
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<RoomState | null>(null);
  const [roleInfo, setRoleInfo] = useState<PrivateRoleInfo | null>(null);
  const [roleHidden, setRoleHidden] = useState(false);
  const [selectedVoteId, setSelectedVoteId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submittedAnswer, setSubmittedAnswer] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [seenQuestionNumber, setSeenQuestionNumber] = useState<number | undefined>(undefined);
  const [seenPhase, setSeenPhase] = useState<string | undefined>(undefined);
  const [now, setNow] = useState(0);

  if (state?.questionNumber !== seenQuestionNumber) {
    setSeenQuestionNumber(state?.questionNumber);
    setSubmitted(false);
    setSubmittedAnswer(null);
    setIsEditing(false);
    setAnswerText("");
  }

  if (state?.phase !== seenPhase) {
    setSeenPhase(state?.phase);
    if (state?.phase !== "voting") {
      setSelectedVoteId(null);
    }
    if (state?.phase === "lobby") {
      setRoleHidden(false);
    }
  }

  const me = state?.players.find((p) => p.id === playerId);
  if (state?.phase === "answering" && me?.hasAnswered && !submitted) {
    setSubmitted(true);
  }

  useEffect(() => {
    const socket = getSocket();
    const onState = (s: RoomState) => setState(s);
    const onRole = (r: PrivateRoleInfo | null) => setRoleInfo(r);
    socket.on("state", onState);
    socket.on("role", onRole);
    return () => {
      socket.off("state", onState);
      socket.off("role", onRole);
    };
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (state?.phase !== "reveal") return;
    if (state.settings.mode === "quiz") {
      const currentMe = state.players.find((p) => p.id === playerId);
      if (!currentMe) return;
      if (currentMe.isCorrect) {
        playMatchSound(false);
      } else {
        playMismatchSound();
      }
      return;
    }
    if (!state.lastResult) return;
    if (state.lastResult.matched) {
      playMatchSound(state.lastResult.milestone);
    } else {
      playMismatchSound();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.phase, state?.questionNumber]);

  const prevPhaseRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (state?.phase === "cleared" && prevPhaseRef.current !== "cleared") {
      if (state.settings.mode === "werewolf" && state.werewolf?.winner === "werewolf") {
        playMismatchSound();
      } else {
        playMatchSound(true);
      }
    }
    prevPhaseRef.current = state?.phase;
  }, [state?.phase, state?.settings.mode, state?.werewolf?.winner]);

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!nickname.trim() || joining) return;
    unlockAudio();
    setJoining(true);
    const socket = getSocket();
    socket.emit("join", { roomId, nickname: nickname.trim(), hostToken }, (res) => {
      setJoining(false);
      if (res.ok) {
        setJoined(true);
        setIsHost(res.isHost);
        setPlayerId(res.playerId);
        setError(null);
      } else {
        setError(res.message);
      }
    });
  }

  function handleSubmitAnswer(e: FormEvent) {
    e.preventDefault();
    const text = answerText.trim();
    if (!text) return;
    unlockAudio();
    getSocket().emit("submit_answer", { text });
    setSubmittedAnswer(text);
    setSubmitted(true);
    setIsEditing(false);
  }

  function startEditing() {
    if (submittedAnswer) {
      setAnswerText(submittedAnswer);
    }
    setIsEditing(true);
  }

  function cancelEditing() {
    if (submittedAnswer) {
      setAnswerText(submittedAnswer);
    }
    setIsEditing(false);
  }

  function startGame() {
    unlockAudio();
    getSocket().emit("start_game");
  }
  function forceMatch() {
    unlockAudio();
    getSocket().emit("force_match");
  }
  function advance() {
    unlockAudio();
    getSocket().emit("advance");
  }
  function startVote() {
    unlockAudio();
    getSocket().emit("start_vote");
  }
  function submitVote(targetPlayerId: string) {
    unlockAudio();
    setSelectedVoteId(targetPlayerId);
    getSocket().emit("submit_vote", { targetPlayerId });
  }
  function closeVote() {
    unlockAudio();
    getSocket().emit("close_vote");
  }
  function restartGame() {
    unlockAudio();
    getSocket().emit("restart_game");
  }
  function setDurationSec(sec: number) {
    getSocket().emit("update_settings", { answerDurationSec: sec });
  }
  function toggleCategory(id: string) {
    if (!state) return;
    const current = state.settings.categoryIds;
    const next = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    if (next.length === 0) return;
    getSocket().emit("update_settings", { categoryIds: next });
  }
  function toggleQuizChapter(id: string) {
    if (!state) return;
    const current = state.settings.quizChapterIds;
    const next = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    if (next.length === 0) return;
    getSocket().emit("update_settings", { quizChapterIds: next });
  }
  function toggleNightCategory(id: string) {
    if (!state) return;
    const current = state.settings.nightCategoryIds;
    const next = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    if (next.length === 0) return;
    getSocket().emit("update_settings", { nightCategoryIds: next });
  }
  function toggleWerewolfCategory(id: string) {
    if (!state) return;
    const current = state.settings.werewolfCategoryIds;
    const next = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    if (next.length === 0) return;
    getSocket().emit("update_settings", { werewolfCategoryIds: next });
  }
  function setWerewolfRounds(rounds: number) {
    getSocket().emit("update_settings", { werewolfMaxRounds: rounds });
  }
  function setWerewolfMatchGoal(goal: number) {
    getSocket().emit("update_settings", { werewolfMatchGoal: goal });
  }
  function setWerewolfWolfCount(count: number) {
    getSocket().emit("update_settings", { werewolfWolfCount: count });
  }
  function setMode(mode: GameMode) {
    getSocket().emit("update_settings", { mode });
  }
  function submitQuickAnswer(text: string) {
    unlockAudio();
    getSocket().emit("submit_answer", { text });
    setSubmittedAnswer(text);
    setAnswerText(text);
    setSubmitted(true);
    setIsEditing(false);
  }
  function toggleCorrect(targetPlayerId: string) {
    unlockAudio();
    getSocket().emit("toggle_correct", { playerId: targetPlayerId });
  }

  if (!joined) {
    return (
      <main className="container">
        <h1>ルームに参加</h1>
        <p>
          ルームコード: <strong>{roomId}</strong>
        </p>
        {hostToken && <p className="badge" style={{ alignSelf: "flex-start" }}>ホストとして参加します</p>}
        <form onSubmit={handleJoin}>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="ニックネーム"
            maxLength={20}
            autoFocus
          />
          <button type="submit" disabled={joining}>
            参加する
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  if (!state) {
    return (
      <main className="container">
        <p>読み込み中...</p>
      </main>
    );
  }

  const secondsLeft = state.answerDeadline && now > 0
    ? Math.max(0, Math.ceil((state.answerDeadline - now) / 1000))
    : null;
  const answeredCount = state.players.filter((p) => p.hasAnswered).length;
  const isQuiz = state.settings.mode === "quiz";
  const isWerewolf = state.settings.mode === "werewolf";
  const werewolf = state.werewolf;
  const isMaruBatsu = isQuiz && (state.currentQuestion ?? "").startsWith("○×");
  const ranking = [...state.players].sort((a, b) => b.score - a.score);
  const canStartWerewolf = !isWerewolf || state.players.length >= WEREWOLF_MIN_PLAYERS;
  const hasVoted = playerId ? Boolean(werewolf?.votedPlayerIds.includes(playerId)) : false;

  const roleBanner =
    isWerewolf && roleInfo && state.phase !== "lobby" && state.phase !== "cleared" ? (
      <div className={`role-card ${roleInfo.role === "werewolf" ? "wolf" : "villager"}`}>
        <div className="role-card-header">
          <strong>
            {roleHidden
              ? "🔒 役職は非表示中"
              : roleInfo.role === "werewolf"
                ? "🐺 あなたは【人狼】です"
                : "🧑‍🌾 あなたは【村人】です"}
          </strong>
          <button
            type="button"
            className="chip role-toggle"
            onClick={() => setRoleHidden((prev) => !prev)}
          >
            {roleHidden ? "表示する" : "隠す"}
          </button>
        </div>
        {!roleHidden && (
          <p className="role-desc">
            {roleInfo.role === "werewolf"
              ? `バレないように答えをズラして全員一致を妨害しよう！${roleInfo.allyNames.length > 0 ? `（仲間の人狼: ${roleInfo.allyNames.join("、")}）` : ""}`
              : "全員で答えを一致させるか、話し合いで人狼を見抜いて追放しよう！"}
          </p>
        )}
      </div>
    ) : null;

  return (
    <main className="container">
      <header className="statusbar">
        {isQuiz ? (
          <span>問題 {state.questionNumber} / {state.totalQuestions}</span>
        ) : isWerewolf && werewolf ? (
          <span>
            ラウンド {werewolf.round} / {werewolf.maxRounds} ・ 一致 {werewolf.matchCount} / {werewolf.matchGoal}
          </span>
        ) : (
          <span>連続一致: {state.streak} / {state.goal}</span>
        )}
        {isHost && <span className="badge">ホスト</span>}
      </header>

      {roleBanner}

      {state.phase === "lobby" && (
        <section className="card">
          <h2>ロビー</h2>
          <p className="hint">参加者:</p>
          <ul>
            {state.players.map((p) => (
              <li key={p.id}>
                {p.nickname}
                {p.id === state.hostPlayerId ? "(ホスト)" : ""}
              </li>
            ))}
          </ul>

          {isWerewolf && (
            <div className="wolf-rules-box">
              <strong>🐺 一致人狼モードのルール</strong>
              <p className="hint">
                参加者の中に「人狼」が紛れ込みます。村人は指定回数の一致または最終投票で人狼を追放すれば勝利！人狼は一致を妨害し、投票で逃げ切れば勝利です。
              </p>
            </div>
          )}

          {isHost ? (
            <>
              <div className="settings-panel">
                <div className="settings-group">
                  <span className="settings-label">ゲームモード</span>
                  <div className="duration-options">
                    <button
                      type="button"
                      className={`chip${state.settings.mode === "streak" ? " selected" : ""}`}
                      onClick={() => setMode("streak")}
                    >
                      一致するまで終われまテン
                    </button>
                    <button
                      type="button"
                      className={`chip${state.settings.mode === "quiz" ? " selected" : ""}`}
                      onClick={() => setMode("quiz")}
                    >
                      クイズモード
                    </button>
                    <button
                      type="button"
                      className={`chip${state.settings.mode === "night" ? " selected" : ""}`}
                      onClick={() => setMode("night")}
                    >
                      🌙 深夜モード(大人向け)
                    </button>
                    <button
                      type="button"
                      className={`chip${state.settings.mode === "werewolf" ? " selected" : ""}`}
                      onClick={() => setMode("werewolf")}
                    >
                      🐺 一致人狼モード
                    </button>
                  </div>
                </div>
                <div className="settings-group">
                  <span className="settings-label">回答時間</span>
                  <div className="duration-options">
                    {ANSWER_DURATION_CHOICES_SEC.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`chip${state.settings.answerDurationMs === sec * 1000 ? " selected" : ""}`}
                        onClick={() => setDurationSec(sec)}
                      >
                        {sec}秒
                      </button>
                    ))}
                  </div>
                </div>
                {isQuiz ? (
                  <div className="settings-group">
                    <span className="settings-label">クイズの章</span>
                    <div className="category-options">
                      {state.availableQuizChapters.map((c) => (
                        <label key={c.id}>
                          <input
                            type="checkbox"
                            checked={state.settings.quizChapterIds.includes(c.id)}
                            onChange={() => toggleQuizChapter(c.id)}
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : state.settings.mode === "night" ? (
                  <div className="settings-group">
                    <span className="settings-label">深夜モードのカテゴリ(大人向けのお題です)</span>
                    <div className="category-options">
                      {state.availableNightCategories.map((c) => (
                        <label key={c.id}>
                          <input
                            type="checkbox"
                            checked={state.settings.nightCategoryIds.includes(c.id)}
                            onChange={() => toggleNightCategory(c.id)}
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : isWerewolf ? (
                  <>
                    <div className="settings-group">
                      <span className="settings-label">お題数(最大ラウンド)</span>
                      <div className="duration-options">
                        {WEREWOLF_ROUND_CHOICES.map((rounds) => (
                          <button
                            key={rounds}
                            type="button"
                            className={`chip${state.settings.werewolfMaxRounds === rounds ? " selected" : ""}`}
                            onClick={() => setWerewolfRounds(rounds)}
                          >
                            {rounds}問
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="settings-group">
                      <span className="settings-label">村人側の目標一致回数</span>
                      <div className="duration-options">
                        {Array.from({ length: state.settings.werewolfMaxRounds }, (_, i) => i + 1).map((goal) => (
                          <button
                            key={goal}
                            type="button"
                            className={`chip${state.settings.werewolfMatchGoal === goal ? " selected" : ""}`}
                            onClick={() => setWerewolfMatchGoal(goal)}
                          >
                            {goal}回
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="settings-group">
                      <span className="settings-label">人狼の人数</span>
                      <div className="duration-options">
                        {WEREWOLF_WOLF_COUNT_CHOICES.map((count) => (
                          <button
                            key={count}
                            type="button"
                            className={`chip${state.settings.werewolfWolfCount === count ? " selected" : ""}`}
                            onClick={() => setWerewolfWolfCount(count)}
                          >
                            {count}人{count === 2 ? " (5人以上で有効)" : ""}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="settings-group">
                      <span className="settings-label">お題のカテゴリ</span>
                      <div className="category-options">
                        {state.availableWerewolfCategories.map((c) => (
                          <label key={c.id}>
                            <input
                              type="checkbox"
                              checked={state.settings.werewolfCategoryIds.includes(c.id)}
                              onChange={() => toggleWerewolfCategory(c.id)}
                            />
                            {c.label}
                          </label>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="settings-group">
                    <span className="settings-label">お題のカテゴリ</span>
                    <div className="category-options">
                      {state.availableCategories.map((c) => (
                        <label key={c.id}>
                          <input
                            type="checkbox"
                            checked={state.settings.categoryIds.includes(c.id)}
                            onChange={() => toggleCategory(c.id)}
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {!canStartWerewolf && (
                <p className="error">
                  一致人狼モードは{WEREWOLF_MIN_PLAYERS}人以上で開始できます（現在 {state.players.length}人）
                </p>
              )}
              <button onClick={startGame} disabled={!canStartWerewolf}>
                ゲーム開始
              </button>
            </>
          ) : (
            <p className="hint">ホストの開始を待っています…</p>
          )}
        </section>
      )}

      {state.phase === "answering" && (
        <section>
          <h2>{isQuiz ? `第${state.questionNumber}問` : `お題 ${state.questionNumber}問目`}</h2>
          <p className="question">{state.currentQuestion}</p>
          {secondsLeft !== null && <p className="timer">残り {secondsLeft} 秒</p>}
          {!submitted || isEditing ? (
            <>
              {submitted && (
                <p className="hint">
                  他の人を待っています…({answeredCount}/{state.players.length})
                </p>
              )}
              {isMaruBatsu && (
                <div className="duration-options">
                  <button
                    type="button"
                    className={`chip${(answerText === "○" || (!answerText && submittedAnswer === "○")) ? " selected" : ""}`}
                    onClick={() => submitQuickAnswer("○")}
                  >
                    ○
                  </button>
                  <button
                    type="button"
                    className={`chip${(answerText === "×" || (!answerText && submittedAnswer === "×")) ? " selected" : ""}`}
                    onClick={() => submitQuickAnswer("×")}
                  >
                    ×
                  </button>
                </div>
              )}
              <form onSubmit={handleSubmitAnswer}>
                <input
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="回答を入力"
                  maxLength={100}
                  autoFocus
                />
                <div className="formActions">
                  <button type="submit" style={{ flex: 1 }}>
                    {submitted ? "回答を変更する" : "回答する"}
                  </button>
                  {submitted && (
                    <button type="button" className="secondary" onClick={cancelEditing}>
                      キャンセル
                    </button>
                  )}
                </div>
              </form>
            </>
          ) : (
            <div className="card submitted-box">
              <p>
                ✓ 回答送信済み
                {submittedAnswer ? (
                  <>
                    : <strong>{submittedAnswer}</strong>
                  </>
                ) : null}
              </p>
              <p className="hint">
                他の人を待っています…({answeredCount}/{state.players.length})
              </p>
              <button type="button" className="secondary" onClick={startEditing}>
                回答を修正する
              </button>
            </div>
          )}
        </section>
      )}

      {state.phase === "reveal" && isQuiz && (
        <section>
          <h2>正解: {state.correctAnswerText}</h2>
          {state.currentQuestion && <p className="question">{state.currentQuestion}</p>}
          <ul>
            {state.players.map((p) => (
              <li key={p.id}>
                <span className={p.isCorrect ? "correct" : "incorrect"}>{p.isCorrect ? "○" : "×"}</span>{" "}
                {p.nickname}: {p.answer ?? "(未回答)"} (スコア: {p.score})
                {isHost && (
                  <button className="secondary" onClick={() => toggleCorrect(p.id)}>
                    {p.isCorrect ? "不正解にする" : "正解にする"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {isHost ? (
            <div className="revealActions">
              <button onClick={advance}>次の問題へ進む</button>
            </div>
          ) : (
            <p className="hint">ホストが次に進めるのを待っています…</p>
          )}
        </section>
      )}

      {state.phase === "reveal" && !isQuiz && (
        <section>
          {state.lastResult?.matched ? (
            <Confetti key={state.questionNumber} />
          ) : (
            <Dismay key={state.questionNumber} />
          )}
          {state.lastResult?.matched && state.lastResult.milestone && (
            <StreakBurst key={`streak-${state.questionNumber}`} streak={state.streak} />
          )}
          <h2 className={state.lastResult?.matched ? undefined : "mismatch-heading"}>
            {state.lastResult?.matched ? "一致！" : "不一致…"}
          </h2>
          {state.currentQuestion && <p className="question">{state.currentQuestion}</p>}
          {isWerewolf && werewolf && (
            <p className="hint">
              一致数: {werewolf.matchCount} / {werewolf.matchGoal}
              {werewolf.round >= werewolf.maxRounds
                ? "（規定ラウンド終了！話し合って最終投票へ進もう）"
                : `（残り ${werewolf.maxRounds - werewolf.round} 問）`}
            </p>
          )}
          <ul>
            {state.players.map((p) => (
              <li key={p.id}>
                {p.nickname}: {p.answer ?? "(未回答)"}
              </li>
            ))}
          </ul>
          {isHost ? (
            <div className="revealActions">
              {!state.lastResult?.matched && (
                <button className="secondary" onClick={forceMatch}>
                  強制一致にする
                </button>
              )}
              {isWerewolf && werewolf && werewolf.round >= werewolf.maxRounds ? (
                <button onClick={startVote}>最終投票へ進む 🗳️</button>
              ) : (
                <>
                  <button onClick={advance}>次の問題へ進む</button>
                  {isWerewolf && (
                    <button className="secondary" onClick={startVote}>
                      今すぐ投票する 🗳️
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="hint">
              {isWerewolf ? "話し合いタイム！ホストの操作を待っています…" : "ホストが次に進めるのを待っています…"}
            </p>
          )}
        </section>
      )}

      {state.phase === "voting" && isWerewolf && werewolf && (
        <section className="card">
          <h2>🗳️ 人狼は誰だ？投票タイム</h2>
          <p className="hint">
            人狼だと思う1人を選んでください（最多得票が同数の場合は追放失敗＝人狼の勝利になります）。
          </p>
          <div className="vote-grid">
            {state.players
              .filter((p) => p.id !== playerId)
              .map((p) => {
                const selected = selectedVoteId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`chip vote-btn${selected ? " selected" : ""}`}
                    onClick={() => submitVote(p.id)}
                  >
                    {p.nickname}
                    {selected ? " ✓" : ""}
                  </button>
                );
              })}
          </div>
          <p className="hint">
            {hasVoted ? "✓ 投票済み（変更もできます）" : "未投票"} ・ 投票状況: {werewolf.votedPlayerIds.length} /{" "}
            {state.players.length}
          </p>
          {isHost && (
            <button type="button" className="secondary" onClick={closeVote}>
              投票を締め切る
            </button>
          )}
        </section>
      )}

      {state.phase === "cleared" && isQuiz && (
        <section className="card">
          <Confetti pieceCount={220} />
          <h2>クイズ終了！ 🎉</h2>
          <ol>
            {ranking.map((p) => (
              <li key={p.id}>
                {p.nickname}: {p.score}問正解
              </li>
            ))}
          </ol>
          {isHost && <button onClick={restartGame}>もう一度あそぶ</button>}
        </section>
      )}

      {state.phase === "cleared" && isWerewolf && werewolf && (
        <section className="card">
          <WerewolfResult werewolf={werewolf} players={state.players} />
          {isHost && <button onClick={restartGame}>もう一度あそぶ</button>}
        </section>
      )}

      {state.phase === "cleared" && !isQuiz && !isWerewolf && (
        <section className="card">
          <Confetti pieceCount={220} />
          <h2>クリア！ 🎉</h2>
          <p>10回連続一致達成！</p>
          {isHost && <button onClick={restartGame}>もう一度あそぶ</button>}
        </section>
      )}
    </main>
  );
}
