# クエスト 4：第三の試練：イノシシ王

ドロッグは北門でグリクに合流する。目的は「肉を運ぶため」だそうだ。銀松の滝で、ドロッグの冗談は本物の助言に変わり、兄弟でイノシシ王を仕留める。

::: story
id: prologue.trial-boar-king
chapter: prologue
map: overworld
:::

::: dialogue
npc: drogg-north-gate
branch: objective:meet-drogg-north-gate
speaker: ドロッグ
:::

来たな。親父に、肉を持って帰るのを手伝えって言われてな。それだけだ。心配してるからじゃないぞ。

[グリク] 父さん、心配してるんだな。

心配どころじゃない、震え上がってるさ。これも親父には内緒な。

イノシシ王は、北の道を上った銀松林を縄張りにしてる。年寄りで、でかくて、朝メシ抜きのオレンよりタチが悪い。

足跡は、松林の上のほうから始まってる。探してこい。俺はすぐ後ろにいる。

::: dialogue
npc: drogg-north-gate
branch: objective:track-the-boar-king
speaker: ドロッグ
:::

北だ、銀松林を登っていけ。足跡を探せ。見逃しようがない。木が勝手に寝転がったりはしないからな。

::: dialogue
npc: drogg-north-gate
branch: always
speaker: ドロッグ
:::

銀松林はあっちだ。おっかないほうな。

::: scene
id: prologue.boar-king-trail
:::

それは足跡というより、もはや一本の道だった。若木はなぎ倒され、石はひっくり返され、地面は畝のように掘り返されている。

蹄の跡は一つ残らず、グリクが両手を並べて広げた幅よりも大きい。

[グリク] 滝のほうへ登っていったな。

前方のどこかから、水音の向こうに、低くきしむような鼻息が聞こえてくる。

::: dialogue
npc: drogg-falls
branch: objective:talk-to-drogg-falls
speaker: ドロッグ
:::

聞こえたか？高台にいるな。俺たちが来たのに気づいてる。

聞け、グリク。今回ばかりは、冗談抜きだ。

あんなでかい獣が向かってくると、体じゅうが後ずさりしたがる。だが、下がるな。後ろ向きに走って、あいつから逃げ切れるわけがないだろ。

横へ避けろ。やり過ごせ。向きを変えるところを叩け。狩りなんて、結局それだけだ。立っちゃいけない場所を知ってるかどうか、ってな。

[グリク] 兄貴。ありがとう。

しんみりさせんなよ。ほら、行け。まずいことになったら、俺がここにいる。ならないけどな。

::: dialogue
npc: drogg-falls
branch: objective:defeat-boar-king
speaker: ドロッグ
:::

高台の上だ。横に避けて、それから叩け。怒り出すだろうが、そのときこそ頭は冷やしとけ。

::: dialogue
npc: drogg-falls
branch: always
speaker: ドロッグ
:::

滝はうるさいな。ちょうどいい。俺の心臓の音をごまかしてくれる。

::: scene
id: prologue.boar-king-felled
:::

イノシシ王はふらつき、うめき、苔の上に倒れ込んだ。地面が一度だけ揺れ、森は静まり返った。

[ドロッグ] やったな。グリク、本当にやりやがった！

[ドロッグ] 親父に見せるのが待ちきれねえ！村じゅうにもな！

ドロッグは巨大なイノシシを肩に担ぎ上げ、よろけ、笑い、山を下りはじめた。

[ドロッグ] 言っただろ、肉を運びに来たってな。

::: dialogue
npc: borak
map: guild-hall
branch: quest:prologue-trial-boar-king
speaker: ボラク
:::

銀松林のイノシシ王。俺の親父もあいつに挑み、俺も挑んだ。次はお前の番だ。

ドロッグが北門で待っている。行け。
