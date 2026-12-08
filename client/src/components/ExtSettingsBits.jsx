// LadyTube: 管理画面の項目で使う小さな部品 (見た目は womanlive-ext.css の .wlext-pc-only・.wlext-qh* (.wlext-help-* は検索のヘルプが使う))。
//  ・PcOnly: 項目の見出しの右端に出す「※サーバーを動かしているPCのみ」。項目の中の説明文には書かない。
//    title に、PC からだけに限られる操作を書く (項目の一部だけが限られる場合に、どこまでかを示す)。
//    見出しの h2 の中に置く。メニュー (ExtSettingsParts.jsx の sectionsOf) は、この印の文字を項目名から外す。
//  ・Help: 細かい説明を隠しておく「？」。マウスを重ねるか、押すと出る (押すと固定。外を押すか Esc で閉じる)。
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function PcOnly({ title }) {
    return <small className="wlext-pc-only" title={title}>※サーバーを動かしているPCのみ</small>;
}

export function Help({ children }) {
    const [pin, setPin] = useState(false);
    const [hover, setHover] = useState(false);
    const box = useRef(null), pop = useRef(null);
    const show = pin || hover;

    // 押して固定したら、外を押すか Esc で閉じる
    useEffect(() => {
        if (!pin) return;
        const away = (e) => { if (box.current && !box.current.contains(e.target)) setPin(false); };
        const esc = (e) => { if (e.key === 'Escape') setPin(false); };
        document.addEventListener('pointerdown', away);
        document.addEventListener('keydown', esc);
        return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
    }, [pin]);

    // 画面の右にはみ出すときは、はみ出した分だけ左へずらす
    useLayoutEffect(() => {
        const p = pop.current;
        if (!show || !p) return;
        p.style.transform = '';
        // window.innerWidth は、はみ出した分だけ広がることがある (スマホの表示)。画面の幅は clientWidth で測る
        const over = p.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
        if (over > 0) p.style.transform = 'translateX(' + (-over) + 'px)';
    }, [show]);

    // 触っただけで hover になる端末では、押したときの固定だけにする (マウスのときだけ重ねて出す)
    const mouse = (on) => (e) => { if (e.pointerType === 'mouse') setHover(on); };
    return (
        <span ref={box} className="wlext-qh" onPointerEnter={mouse(true)} onPointerLeave={mouse(false)}>
            <button type="button" className="wlext-qh-btn" aria-label="詳しい説明" aria-expanded={show} onClick={() => setPin(p => !p)}>?</button>
            {show && <span ref={pop} className="wlext-qh-pop" role="tooltip">{children}</span>}
        </span>
    );
}
