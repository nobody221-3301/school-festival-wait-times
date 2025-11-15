import React, { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export default function App() {
  const [attractions, setAttractions] = useState([]);
  const [reports, setReports] = useState({});
  const [user, setUser] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data: authSub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });

    supabase.from("attractions").select("*").then(({ data }) => setAttractions(data ?? []));

    supabase.from("wait_times").select("*").order("created_at", { ascending: false })
      .then(({ data }) => {
        const grouped = {};
        (data ?? []).forEach((r) => {
          grouped[r.attraction_id] = grouped[r.attraction_id] || [];
          grouped[r.attraction_id].push(r);
        });
        setReports(grouped);
      });

    const channel = supabase
      .channel("public:wait_times")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "wait_times" }, (payload) => {
        const newRow = payload.new;
        setReports((prev) => {
          const copy = { ...prev };
          copy[newRow.attraction_id] = [newRow, ...(copy[newRow.attraction_id] || [])];
          return copy;
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (authSub?.subscription) authSub.subscription.unsubscribe();
    };
  }, []);

  const signInWithMagicLink = async () => {
    const email = prompt("ボランティアのメールアドレスを入れてください（magic link送信）");
    if (!email) return;
    const { error } = await supabase.auth.signInWithOtp({ email });
    if (error) alert("送信エラー: " + error.message);
    else alert("メールにログインリンクを送りました。受信したリンクでログインしてください。");
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  const reportWait = async (attractionId) => {
    if (!user) return alert("ログインしてください");
    const minutesStr = prompt("待ち時間（分）を入力してください");
    if (!minutesStr) return;
    const minutes = parseInt(minutesStr, 10);
    if (Number.isNaN(minutes) || minutes < 0) return alert("正しい数字を入力してください");
    const { error } = await supabase.from("wait_times").insert({
      attraction_id: attractionId,
      minutes,
      reporter_id: user.id,
    });
    if (error) alert("送信エラー: " + error.message);
    else alert("報告しました。");
  };

  return (
    <div style={{ padding: 20 }}>
      <h1>学校祭 待ち時間モニター（テスト）</h1>
      <div style={{ marginBottom: 12 }}>
        {user ? (
          <div>
            ログイン: {user.email} <button onClick={signOut}>ログアウト</button>
          </div>
        ) : (
          <button onClick={signInWithMagicLink}>ボランティアでログイン（メール）</button>
        )}
      </div>

      <ul>
        {attractions.map((a) => {
          const latest = (reports[a.id] && reports[a.id][0]) || null;
          return (
            <li key={a.id} style={{ marginBottom: 12 }}>
              <strong>{a.name}</strong> {a.location && <span>({a.location})</span>}
              <div style={{ fontSize: 14, color: "#555" }}>{a.description}</div>
              <div style={{ marginTop: 6 }}>
                現在の待ち時間: {latest ? `${latest.minutes} 分（${new Date(latest.created_at).toLocaleTimeString()}）` : "報告なし"}
              </div>
              <div style={{ marginTop: 6 }}>
                <button onClick={() => reportWait(a.id)} disabled={!user}>
                  待ち時間を報告
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
