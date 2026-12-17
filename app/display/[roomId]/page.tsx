"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { getSocket } from "@/lib/useSocket";
import type { RoomState } from "@/lib/types";
import { playMatchSound, playMismatchSound, unlockAudio } from "@/lib/sound";
import Confetti from "@/app/components/Confetti";
import Dismay from "@/app/components/Dismay";
import StreakBurst from "@/app/components/StreakBurst";
import WerewolfResult from "@/app/components/WerewolfResult";

export default function DisplayPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = (params.roomId ?? "").toString().toUpperCase();

  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [soundOn, setSoundOn] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    socket.emit("watch", { roomId }, (res) => {
      if (!res.ok) setError(res.message ?? "ルームが見つかりません");
    });
    const onState = (s: RoomState) => setState(s);
    socket.on("state", onState);
    return () => {
      socket.off("state", onState);
    };
  }, [roomId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!soundOn) return;
    if (state?.phase !== "reveal") return;
    if (state.settings.mode === "quiz") {
      const anyCorrect = state.players.some((p) => p.isCorrect);
      if (anyCorrect) {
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
  }, [soundOn, state?.phase, state?.questionNumber]);

  const prevPhaseRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (soundOn && state?.phase === "cleared" && prevPhaseRef.current !== "cleared") {
      if (state.settings.mode === "werewolf" && state.werewolf?.winner === "werewolf") {
        playMismatchSound();
      } else {
        playMatchSound(true);
      }
    }
    prevPhaseRef.current = state?.phase;
  }, [soundOn, state?.phase, state?.settings.mode, state?.werewolf?.winner]);

  function enableSound() {
    unlockAudio();
    setSoundOn(true);
  }

  if (error) {
    return (
      <main className="container display">
        <p className="error">{error}</p>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="container display">
        <p>読み込み中...</p>
      </main>
    );
  }

  const secondsLeft = state.answerDeadline && now > 0
    ? Math.max(0, Math.ceil((state.answerDeadline - now) / 1000))
    : null;
  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}/play/${state.roomId}` : "";
  const isQuiz = state.settings.mode === "quiz";
  const isNight = state.settings.mode === "night";
  const isWerewolf = state.settings.mode === "werewolf";
  const werewolf = state.werewolf;
  const [categoryOptions, selectedCategoryIds] = isQuiz
    ? [state.availableQuizChapters, state.settings.quizChapterIds]
    : isNight
      ? [state.availableNightCategories, state.settings.nightCategoryIds]
      : isWerewolf
        ? [state.availableWerewolfCategories, state.settings.werewolfCategoryIds]
        : [state.availableCategories, state.settings.categoryIds];
  const selectedCategoryLabels = categoryOptions
    .filter((c) => selectedCategoryIds.includes(c.id))
    .map((c) => c.label);
  const ranking = [...state.players].sort((a, b) => b.score - a.score);
  const anyCorrect = state.players.some((p) => p.isCorrect);

  return (
    <main className="container display">
      <header className="statusbar big">
        <span>ルーム: {state.roomId}</span>
        {isQuiz ? (
          <span>問題 {state.questionNumber} / {state.totalQuestions}</span>
        ) : isWerewolf && werewolf ? (
          <span>
            ラウンド {werewolf.round} / {werewolf.maxRounds} ・ 一致 {werewolf.matchCount} / {werewolf.matchGoal}
          </span>
        ) : (
          <span>
            連続一致: {state.streak} / {state.goal}
          </span>
        )}
        <button type="button" className="secondary sound-toggle" onClick={enableSound}>
          {soundOn ? "🔊 音声ON" : "🔈 音声を有効にする"}
        </button>
      </header>

      {state.phase === "lobby" && (
        <section>
          <h1>参加者を待っています</h1>
          <p className="joinurl">参加用URL: {joinUrl}</p>
          <p className="hint center">
            {isQuiz
              ? "クイズモード"
              : isNight
                ? "🌙 深夜モード"
                : isWerewolf
                  ? `🐺 一致人狼モード (目標${state.settings.werewolfMatchGoal}回一致 / 最大${state.settings.werewolfMaxRounds}問 / 人狼${werewolf?.wolfCount ?? 1}人)`
                  : "一致モード"}{" "}
            / 回答時間: {state.settings.answerDurationMs / 1000}秒 / {isQuiz ? "章" : "カテゴリ"}:{" "}
            {selectedCategoryLabels.join("、")}
          </p>
          <ul className="playergrid">
            {state.players.map((p) => (
              <li key={p.id}>{p.nickname}</li>
            ))}
          </ul>
        </section>
      )}

      {state.phase === "answering" && (
        <section>
          <h1>{state.currentQuestion}</h1>
          {secondsLeft !== null && <p className="timer big">残り {secondsLeft} 秒</p>}
          <ul className="playergrid">
            {state.players.map((p) => (
              <li key={p.id} className={p.hasAnswered ? "answered" : ""}>
                {p.nickname}
                {p.hasAnswered ? " ✓" : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {state.phase === "reveal" && isQuiz && (
        <section>
          {anyCorrect ? <Confetti key={state.questionNumber} /> : <Dismay key={state.questionNumber} />}
          <h1 className={anyCorrect ? "matched" : "mismatched"}>正解: {state.correctAnswerText}</h1>
          {state.currentQuestion && <p className="question">{state.currentQuestion}</p>}
          <ul className="playergrid">
            {state.players.map((p) => (
              <li key={p.id} className={p.isCorrect ? "answered" : ""}>
                {p.nickname}: <strong>{p.answer ?? "(未回答)"}</strong> ({p.isCorrect ? "○" : "×"} / スコア{p.score})
              </li>
            ))}
          </ul>
          <p className="hint center">ホストが次の問題に進めるのを待っています…</p>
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
            <StreakBurst key={`streak-${state.questionNumber}`} streak={state.streak} pieceCount={70} />
          )}
          <h1 className={state.lastResult?.matched ? "matched" : "mismatched"}>
            {state.lastResult?.matched ? "一致！" : "不一致…"}
          </h1>
          {state.currentQuestion && <p className="question">{state.currentQuestion}</p>}
          <ul className="playergrid">
            {state.players.map((p) => (
              <li key={p.id}>
                {p.nickname}: <strong>{p.answer ?? "(未回答)"}</strong>
              </li>
            ))}
          </ul>
          <p className="hint center">
            {isWerewolf
              ? "話し合いタイム！ホストが次の問題または投票へ進めるのを待っています…"
              : "ホストが次の問題に進めるのを待っています…"}
          </p>
        </section>
      )}

      {state.phase === "voting" && isWerewolf && werewolf && (
        <section>
          <h1>🗳️ 人狼投票タイム！</h1>
          <p className="hint center">
            各自の端末から、人狼だと思う1人に投票してください（最多得票が同数の場合は追放失敗＝人狼の勝利）
          </p>
          <ul className="playergrid">
            {state.players.map((p) => {
              const voted = werewolf.votedPlayerIds.includes(p.id);
              return (
                <li key={p.id} className={voted ? "answered" : ""}>
                  {p.nickname}
                  {voted ? " ✓ 投票済み" : ""}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {state.phase === "cleared" && isQuiz && (
        <section>
          <Confetti pieceCount={220} />
          <h1 className="matched cleared-title">クイズ終了！ 🎉</h1>
          <ol className="playergrid">
            {ranking.map((p) => (
              <li key={p.id}>
                {p.nickname}: {p.score}問正解
              </li>
            ))}
          </ol>
        </section>
      )}

      {state.phase === "cleared" && isWerewolf && werewolf && (
        <section>
          <WerewolfResult werewolf={werewolf} players={state.players} displayMode />
        </section>
      )}

      {state.phase === "cleared" && !isQuiz && !isWerewolf && (
        <section>
          <Confetti pieceCount={220} />
          <h1 className="matched cleared-title">クリア！ 🎉 10回連続一致達成！</h1>
        </section>
      )}
    </main>
  );
}
