// LadyTube: 押せる div / span を、ボタンとして読ませ、Tab で届き、Enter・Space で押せるようにする props。
//   <div onClick={fn} {...pressable()}>   選んでいるかを持つもの (並び替え・表示の切り替え・絞り込みの項目) は <div onClick={fn} {...pressable(選択中か)}> (aria-pressed)
// onClick は呼ぶ側で書く (描画中に ref などを読む関数を、関数の引数として渡さないため)。見た目は変えない
// (フォーカスの枠は womanlive-ext.css の [role="button"]:focus-visible)。a の中には置かない (a も押せるので入れ子になる)。
export function pressable(pressed) {
    const p = {
        role: 'button',
        tabIndex: 0,
        onKeyDown: (e) => {
            // 子の入力欄などで押したキーは取らない
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.currentTarget.click(); }
        },
    };
    if (pressed !== undefined) p['aria-pressed'] = !!pressed;
    return p;
}
