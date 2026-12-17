"use client";

import Confetti from "@/app/components/Confetti";
import Dismay from "@/app/components/Dismay";
import type { PublicPlayer, WerewolfState } from "@/lib/types";

interface WerewolfResultProps {
  werewolf: WerewolfState;
  players: PublicPlayer[];
  displayMode?: boolean;
}

function getReasonMessage(werewolf: WerewolfState, players: PublicPlayer[]): string {
  switch (werewolf.winReason) {
    case "matched":
      return `${werewolf.matchGoal}回の全員一致を達成し、人狼の妨害を打ち破りました！`;
    case "wolf_caught": {
      const executed = players.find((p) => p.id === werewolf.executedPlayerId);
      return `投票で人狼（${executed?.nickname ?? werewolf.wolfNames.join("、")}）を見事追放しました！`;
    }
    case "wolf_left":
      return "人狼が退出したため、村人側の勝利となりました。";
    case "wolf_escaped": {
      if (werewolf.executedPlayerId) {
        const executed = players.find((p) => p.id === werewolf.executedPlayerId);
        return `${executed?.nickname ?? "村人"} を追放してしまいました…（無実の村人でした！）`;
      }
      return "票が割れてしまい、人狼を追放できませんでした…";
    }
    default:
      return "";
  }
}

export default function WerewolfResult({ werewolf, players, displayMode = false }: WerewolfResultProps) {
  const villagerWon = werewolf.winner === "villager";
  const reason = getReasonMessage(werewolf, players);
  const wolfLabel = werewolf.wolfNames.length > 0 ? werewolf.wolfNames.join("、") : "不明";

  return (
    <>
      {villagerWon ? <Confetti pieceCount={220} /> : <Dismay />}
      {displayMode ? (
        <h1 className={villagerWon ? "matched cleared-title" : "mismatched"}>
          {villagerWon ? "村人側の勝利！ 🎉" : "人狼側の勝利… 🐺"}
        </h1>
      ) : (
        <h2 className={villagerWon ? undefined : "mismatch-heading"}>
          {villagerWon ? "村人側の勝利！ 🎉" : "人狼側の勝利… 🐺"}
        </h2>
      )}
      {reason && <p className={displayMode ? "hint center" : undefined}>{reason}</p>}
      <div className="wolf-reveal-box">
        <span className="wolf-reveal-label">🐺 人狼の正体</span>
        <strong>{wolfLabel}</strong>
      </div>
      {werewolf.voteTallies.length > 0 && (
        <div className="vote-results">
          <p className="settings-label">投票結果</p>
          <ul className={displayMode ? "playergrid" : undefined}>
            {werewolf.voteTallies.map((t) => {
              const isWolf = werewolf.wolfPlayerIds.includes(t.playerId);
              const isExecuted = werewolf.executedPlayerId === t.playerId;
              return (
                <li key={t.playerId} className={isExecuted ? "executed" : undefined}>
                  <div>
                    {isWolf ? "🐺 " : ""}
                    {t.nickname}: <strong>{t.votes}票</strong>
                    {isExecuted ? " (追放)" : ""}
                  </div>
                  {t.voters.length > 0 && (
                    <div className="hint" style={{ fontSize: "0.8rem" }}>
                      投票: {t.voters.join("、")}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
