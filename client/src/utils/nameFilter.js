// LadyTube: 一覧のページ (メーカー・シリーズ・出演者・タグ) の「名前で絞る」欄の状態と照合 (v3.21.0)。欄の部品は components/ExtListParts.jsx の ExtNameFilter。
//   const f = useNameFilter();   // f.text (欄の文字)・f.setText・f.active (絞っているか)・f.match(...照合する文字) → 当てはまるか
//   list.filter(x => f.match(x.name, x.furigana))
// 空白で区切った語をすべて含むものだけ (AND)。全角半角・ひらがなカタカナ・英字の大小は区別しない (nameFold)。
// 欄の文字は URL の ?name= にも置き換えて (履歴は増やさない)、出演者のページなどへ移って戻っても残す。
import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { nameFold } from './namekey';

const PARAM = 'name';

export function useNameFilter() {
    const [params, setParams] = useSearchParams();
    const [text, setTextState] = useState(() => params.get(PARAM) || '');
    const setText = (v) => {
        setTextState(v);
        setParams(prev => {
            const next = new URLSearchParams(prev);
            if (v) next.set(PARAM, v); else next.delete(PARAM);
            return next;
        }, { replace: true });
    };
    // 数百件の描き直しで打鍵が引っかからないよう、照合は遅らせた値で行う
    const deferred = useDeferredValue(text);
    const matcher = useMemo(() => {
        const words = nameFold(deferred).split(/\s+/).filter(Boolean);
        return {
            active: words.length > 0,
            match: (...fields) => {
                if (!words.length) return true;
                const hay = fields.map(nameFold).join('\n');
                return words.every(w => hay.includes(w));
            },
        };
    }, [deferred]);
    return { text, setText, ...matcher };
}
