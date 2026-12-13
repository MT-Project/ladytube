// LadyTube: 出演者のお気に入りのハート (v3.26.0)。出演者のページ (label 付きのボタン) と、出演者一覧のカード (画像の左上の丸) で使う。
// onToggle が無いときは押せない印だけ (一覧の選択モード。カードを押すと選択になる)。カードは <a> なので、押したときは移動させない
import { Icon } from './ExtIcon';

export default function ExtFavButton({ on, onToggle, label }) {
    if (!onToggle) return on ? <span className="wlext-fav-btn on" role="img" aria-label="お気に入り"><Icon name="heart" size="1em" /></span> : null;
    const text = on ? 'お気に入りから外す' : 'お気に入りに追加';
    return (
        <button type="button" className={'wlext-fav-btn' + (on ? ' on' : '')} aria-pressed={!!on} aria-label={label ? undefined : text} title={text}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle(); }}>
            <Icon name="heart" size="1em" />{label && <span>{label}</span>}
        </button>
    );
}
