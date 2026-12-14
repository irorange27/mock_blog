---
title: 古法时代，数据结构之美：jieba 中文分词源码与数据结构解析
date: 2026-12-03 08:48:29
updated: 2026-12-03 10:30:00
path: /posts/the-beauty-of-gold-era
categories: '技术'
tags:
  - jieba
  - NLP
  - 数据结构
  - 动态规划
  - HMM
description: '在大 vibe 时代回头看 15 年前的 Python 中文分词库 jieba：它是如何用字典、DAG 和三张写死的概率表，把模糊的自然语言一步步降维成干净的数据结构与算法问题的。'
draft: false
---

现在聊自然语言处理，100B 以下都觉得小。回头翻一个将近 15 年前、至今连正式发行版都没有的 Python 库 `jieba`，会有一种很奇妙的抽离感：它没有神经网络，也没写一行 C++，却一路撑起了整个中文 Python 生态的分词底座。

:github{repo="fxsjy/jieba"}

翻完源码会发现，整个库做的事情非常克制：面对中文这种没有空格、满地歧义的语言，它用几种最朴素的数据结构，把问题一层层拆成了确定、可手算的步骤。

从拿到一整段话到输出结果，链路很短：先读入[词典](https://github.com/fxsjy/jieba/blob/master/jieba/dict.txt)建前缀表；用[正则](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py#L44)按标点和空白拆成短句；对每个中文短句建有向无环图（DAG）并做动态规划（DP）；最后把词典不认识的连续单字交给 [`finalseg`](https://github.com/fxsjy/jieba/blob/master/jieba/finalseg/__init__.py) 的隐马尔可夫模型（HMM）兜底。

## 数据结构

### 前缀词典

教材讲分词或者刷 hot100 时，会遇见的一种数据结构是 Trie（字典树）。但如果你真的试过自己手写分词，很快会撞上一堵两难的墙：

- 如果只用普通哈希表存完整词，从 `"南"` 往后扫，查到 `"南京市长"` 不在词典里，你其实不敢停，因为万一词典里收了更长的 `"南京市长江大桥"` 呢？不敢停就只能把所有子串全试一遍，退化成 $O(N^2)$。
- 如果照教材建一棵 Trie 树，确实能随时剪枝，但面对几十万条词表，为每一个字建一个树节点，Python 里几十万个对象加嵌套字典的内存开销和 GC 压力都太重了。

`jieba` 把整棵 Trie 字典树拍扁进一张只有一层的普通 `dict` 里：真正成词的键存词频（正整数），只是某个长词前缀、自己还不成词的键存 `0`。扫描时只靠值的三种状态，就零成本编码了一棵树的结构信息：

- 键不在字典里：相当于 Trie 走到死胡同，后面不可能再成词，立刻 `break` 剪枝。
- 键的值为 `0`：相当于 Trie 的中间节点，当前不算词，但后面还有长词，继续往后扫。
- 键的值大于 `0`：真正成词，把当前终点记下来。

只用一张普通的哈希表（对应源码中的 [`gen_pfdict`](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py#L72-L91) 和 [`get_DAG`](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py#L180-L196)），就同时拿到了哈希表的低内存和 Trie 树的 $O(1)$ 剪枝能力。下面这段脚本可以直接点运行，看这三种状态是怎么配合的：

```python
# 1. 把词拍扁进哈希表：成词存词频，纯前缀存 0
prefix_dict = {}
for word, freq in [("南京市", 2046), ("长江大桥", 3858)]:
    prefix_dict[word] = freq
    for end in range(1, len(word)):
        prefix_dict.setdefault(word[:end], 0)

print("前缀词典:", prefix_dict)

# 2. 从 "南" 出发扫描 "南京市长江大桥"，观察三种状态
sentence = "南京市长江大桥"
for end in range(len(sentence)):
    frag = sentence[: end + 1]
    if frag not in prefix_dict:
        print(f"  {frag!r} 不在字典 -> 死胡同，立刻 break 剪枝")
        break
    elif prefix_dict[frag] == 0:
        print(f"  {frag!r} 值为 0 -> 只是前缀，继续往后扫")
    else:
        print(f"  {frag!r} 值为 {prefix_dict[frag]} -> 真正成词，记下终点 {end}")
```

### DAG 与 DP

中文分词最麻烦的地方在于歧义。朴素的贪心算法（比如正向最大匹配）遇到 `"结婚的和尚未结婚的"`，一上来贪心吃掉 `"和尚"` 就直接切歪了，因为它只看眼前最长，不看全局。

`jieba` 在扫描阶段不做任何决定，只负责用前缀词典把句子里每个位置出发、所有可能成词的**词尾闭区间下标**全部列出来。以 `"南京市长江大桥"` 为例，索引 `0` 到 `6` 扫出来的出边表长这样（每个下标 `x` 代表切出一个词后，下一步跳到 `x + 1`，所以 `0: [0, 1, 2]` 对应跳往 `1, 2, 3`，并非自环）：

```text
0 (南): [0, 1, 2]     -> "南"、"南京"、"南京市"
1 (京): [1, 2]        -> "京"、"京市"
2 (市): [2, 3]        -> "市"、"市长"
3 (长): [3, 4, 6]     -> "长"、"长江"、"长江大桥"
4 (江): [4]           -> "江"
5 (大): [5, 6]        -> "大"、"大桥"
6 (桥): [6]           -> "桥"
```

图一画出来，模糊的语言歧义问题就被翻译成了一个干净的图论问题：找一条从起点到终点的最优路径。`jieba` 采用一元语言模型（Unigram）的独立假设，把句子切分成 $M$ 个词 $w_1, \dots, w_M$ 的联合概率视为各词概率的连乘：

$$
P(w_1, w_2, \dots, w_M) = \prod_{i=1}^{M} \frac{\text{freq}(w_i)}{\text{total}} = \frac{\prod_{i=1}^{M} \text{freq}(w_i)}{\text{total}^M}
$$

为了防止极小浮点数连乘下溢成 `0`，两边取自然对数把乘法变成加法：

$$
\log P(w_1, \dots, w_M) = \sum_{i=1}^{M} \Big( \log \text{freq}(w_i) - \log(\text{total}) \Big)
$$

这个式子顺手解释了词频模型天然偏爱长词的原因：默认词典的总词频 $\text{total} = 60{,}101{,}967$，$\log(\text{total}) \approx 17.91$，每多切出一个词就要多扣一次 17.91。拿下面代码里的默认词频算一遍 `"南京市长江大桥"`，切成 2 个词的 `"南京市 / 长江大桥"` 总分是 -19.94，而切成 4 个词的 `"南京 / 市长 / 江 / 大桥"` 要挨 4 次扣分，总分直接跌到 -36.87。

接着在 DAG 上做**逆向动态规划**：定义 $\text{route}[i]$ 为从第 $i$ 个字到句尾的最大对数概率，边界 $\text{route}[N] = 0$，从右往左递推：

$$
\text{route}[i] = \max_{x \in \text{DAG}[i]} \Big( \log \text{freq}(s[i \dots x]) - \log(\text{total}) + \text{route}[x + 1] \Big)
$$

前面扫出来的 DAG 天然是一张**出边表**（`dag[i]` 存从 `i` 出发能切到的词尾下标）。如果从左往右算 DP，还得额外建一张入边反图；从右往左倒着填表，直接拿着现成的 `dag[i]` 查已经算好的 `route[x + 1]` 就行，不用建反图，算完后从 `0` 一路往右跳就是最终分词结果，连路径都不用反转。

::note{title="证明：为什么逆向 DP 一定能找到全局最优切分？"}
1. **对数变换保序**：$\ln(x)$ 在 $(0, +\infty)$ 上严格单调递增，最大化联合概率 $\prod P(w_i)$ 与最大化对数概率之和 $\sum \log P(w_i)$ 的最优解集合完全相同。

2. **无后效性与最优子结构**：在 Unigram 独立假设下，后缀子串 $s[x+1 \dots N-1]$ 的切分概率只取决于子串本身，与前面如何切分无关。若从 $i$ 出发的最优切分第一词为 $s[i \dots x^*]$，剩余后缀 $s[x^*+1 \dots N-1]$ 必然也是该后缀的最优切分（否则替换成更优后缀切分后，总对数概率严格增大，矛盾），满足 Bellman 最优性原理。

3. **逆拓扑序遍历**：由于每条转移边都是 $i \to x + 1$ 且严格满足 $x + 1 > i$，状态 $\text{route}[i]$ 只依赖更靠右的 $\text{route}[x+1]$。按 $i = N-1, \dots, 0$ 的逆拓扑序遍历一次即可完成计算，时间复杂度为 $O(|V| + |E|)$。
::

可以直接点运行看 `"南京市长江大桥"` 每一步算出来的分数：

```python
from math import log

# 词频取自 https://github.com/fxsjy/jieba/blob/master/jieba/dict.txt
WORD_FREQS = {
    "南京": 7228, "南京市": 2046, "京市": 2, "市长": 8782,
    "长江": 18930, "长江大桥": 3858, "大桥": 3288,
    "南": 24296, "京": 6583, "市": 40141, "长": 40281,
    "江": 6083, "大": 144099, "桥": 8499,
}
TOTAL_FREQ = 60101967


def build_prefix_dict(word_freqs: dict[str, int]) -> dict[str, int]:
    """把词典拍平：成词存词频，纯前缀存 0。"""
    prefix_dict: dict[str, int] = {}
    for word, freq in word_freqs.items():
        prefix_dict[word] = freq
        for end in range(1, len(word)):
            prefix_dict.setdefault(word[:end], 0)
    return prefix_dict


def build_dag(sentence: str, prefix_dict: dict[str, int]) -> dict[int, list[int]]:
    """对每个起始下标，找出所有可能成词的终点下标。"""
    n = len(sentence)
    dag: dict[int, list[int]] = {}

    for start in range(n):
        ends: list[int] = []
        for end in range(start, n):
            fragment = sentence[start : end + 1]
            if fragment not in prefix_dict:
                break  # 前缀不在词典里，直接剪枝
            if prefix_dict[fragment] > 0:
                ends.append(end)

        dag[start] = ends or [start]  # 兜底：至少单字成词
    return dag


def segment_by_dp(
    sentence: str,
    dag: dict[int, list[int]],
    prefix_dict: dict[str, int],
    total_freq: int,
) -> tuple[list[str], list[float], list[int]]:
    """DP：从句尾往句首推，记录每个位置的最大对数概率和最优切分终点。"""
    n = len(sentence)
    log_total = log(total_freq)
    best_score = [0.0] * (n + 1)  # best_score[n] = 0.0 作为边界
    best_end = [0] * n

    for start in range(n - 1, -1, -1):
        max_score = float("-inf")
        chosen_end = start

        for end in dag[start]:
            word = sentence[start : end + 1]
            freq = prefix_dict.get(word) or 1
            score = log(freq) - log_total + best_score[end + 1]
            if score > max_score:
                max_score = score
                chosen_end = end

        best_score[start] = max_score
        best_end[start] = chosen_end

    # 从 0 开始顺着 best_end 一路往右跳，还原分词结果
    tokens: list[str] = []
    pos = 0
    while pos < n:
        end = best_end[pos]
        tokens.append(sentence[pos : end + 1])
        pos = end + 1

    return tokens, best_score, best_end


prefix_dict = build_prefix_dict(WORD_FREQS)
sentence = "南京市长江大桥"
dag = build_dag(sentence, prefix_dict)
tokens, best_score, best_end = segment_by_dp(sentence, dag, prefix_dict, TOTAL_FREQ)

print("DAG:", dag)
for i in range(len(sentence)):
    word = sentence[i : best_end[i] + 1]
    print(f"位置 {i} -> 切到 {best_end[i]} ({word}), 累计对数概率 = {best_score[i]:.4f}")

print("最优切分:", " / ".join(tokens))
```

## HMM

语言也是流变的，词典再大也装不完层出不穷的新词。比如 `"他来到了网易杭研大厦"`，词典里有 `"网易"` 和 `"大厦"`，偏偏没有 `"杭研"`，DAG 只能把 `"杭"` 和 `"研"` 切成两个孤零零的单字。

`jieba` 在回溯路径时遇到单字不会立刻吐出去，而是先攒进缓冲区 `buf`。一旦碰到下一个多字词或者句尾，发现 `buf` 长度大于 1 且不在前缀词典里（源码里的 `not self.FREQ.get(buf)`），就把这段连续单字打包送进 [`finalseg`](https://github.com/fxsjy/jieba/blob/master/jieba/finalseg/__init__.py)，交给 HMM 去猜哪些字其实应该拼成一词。

### 模型与参数

词典帮不上忙时，`jieba` 退回到了单个汉字的构词习惯：用一个 4 状态的隐马尔可夫模型，给每个字打上位置标签：

- `B`（begin，多字词的开头）
- `M`（middle，多字词的中间）
- `E`（end，多字词的结尾）
- `S`（single，单个字成词）

在两个简化假设（**马尔可夫性**：当前状态只看前一个状态；**观测独立性**：当前汉字只依赖当前状态）下，整个模型完全由 3 张概率表（$\pi$、$A$、$B$）决定。有趣的是，这三张表压根不是什么复杂的权重文件，就是提前用语料库算好、直接硬编码在 Python 文件里的字典。比如初始状态概率 $\pi$（[`prob_start.py`](https://github.com/fxsjy/jieba/blob/master/jieba/finalseg/prob_start.py)）长这样：

```python
P = {
    'B': -0.26268660809250016,
    'E': -3.14e+100,
    'M': -3.14e+100,
    'S': -1.4652633398537678,
}
```

一个词绝不可能凭空从词中（`M`）或词尾（`E`）起步，所以作者直接给 `M` 和 `E` 填了个 `-3.14e+100` 当作禁止标记。状态转移概率 $A$（[`prob_trans.py`](https://github.com/fxsjy/jieba/blob/master/jieba/finalseg/prob_trans.py)）和发射概率 $B$（[`prob_emit.py`](https://github.com/fxsjy/jieba/blob/master/jieba/finalseg/prob_emit.py)）也全是这样写死的字典。

### Viterbi 求解

给定汉字序列 $O = (o_0, \dots, o_{T-1})$，在两个独立假设下，一条状态路径 $Y = (y_0, \dots, y_{T-1})$ 的联合对数概率直接拆成一路相加：

$$
\log P(O, Y) = \log \pi(y_0) + \log B(y_0 \to o_0) + \sum_{t=1}^{T-1} \Big( \log A(y_{t-1} \to y_t) + \log B(y_t \to o_t) \Big)
$$

暴力枚举所有组合是 $O(4^T)$，Viterbi 算法则是在状态网格上做动态规划：定义 $V_t(s)$ 为走到第 $t$ 个字且处于状态 $s$ 时的最大累计对数概率，每步只从当前状态的合法前驱集合 $\text{PrevStatus}(s)$（例如 `E` 只能从 `B` 或 `M` 转移过来）里挑最大值，复杂度直接压到线性级别 $O(T \cdot 4^2)$：

$$
V_t(s) = \max_{s' \in \text{PrevStatus}(s)} \Big( V_{t-1}(s') + \log A(s' \to s) \Big) + \log B(s \to o_t)
$$

拿 `"杭研"` 手算一遍，2 个字的合法走法只有 `B -> E`（合成一词）和 `S -> S`（拆成两字）。把源码里的 $\pi$、发射 $B$、转移 $A$ 依次加起来：

- 走 `B -> E`：$-0.2627_{\pi(B)} + (-8.5148)_{B(B\to\text{杭})} + (-0.5108)_{A(B\to E)} + (-8.5079)_{B(E\to\text{研})} = -17.7962$
- 走 `S -> S`：$-1.4653_{\pi(S)} + (-10.0613)_{B(S\to\text{杭})} + (-0.6659)_{A(S\to S)} + (-10.7109)_{B(S\to\text{研})} = -22.9034$

两条路径的对数分差了 5.1072，还原成概率相差约 $e^{5.1072} \approx 165.2$ 倍。`"杭"` 在中文里习惯当词头（杭州、杭州市），`"研"` 习惯当词尾（科研、教研），两者一碰，`B -> E` 毫无悬念胜出，新词 `"杭研"` 就这样被捞了出来。

下面用现代 Python 重写了极简 Viterbi 解码器，概率表摘自 [`jieba/finalseg/`](https://github.com/fxsjy/jieba/tree/master/jieba/finalseg)，可以直接运行看结果：

```python
import math

NEG_INF = -3.14e100
STATES = ("B", "M", "E", "S")

# 每个状态允许的前驱状态，直接剪掉非法转移
ALLOWED_PREV_STATES = {
    "B": ("E", "S"),
    "M": ("B", "M"),
    "E": ("B", "M"),
    "S": ("E", "S"),
}

# 下面三张对数概率表摘自 https://github.com/fxsjy/jieba/tree/master/jieba/finalseg
START_PROB = {"B": -0.2627, "E": NEG_INF, "M": NEG_INF, "S": -1.4653}

TRANS_PROB = {
    "B": {"E": -0.5108, "M": -0.9163},
    "E": {"B": -0.5897, "S": -0.8085},
    "M": {"E": -0.3334, "M": -1.2604},
    "S": {"B": -0.7212, "S": -0.6659},
}

EMIT_B = {"网": -7.1871, "易": -8.8418, "杭": -8.5148, "研": -6.4543, "大": -4.6151, "厦": -10.0754}
EMIT_M = {"网": -8.8782, "易": -7.3943, "杭": -9.8532, "研": -8.2753, "大": -3.8459, "厦": -11.6811}
EMIT_E = {"网": -7.9658, "易": -7.1735, "杭": -11.5384, "研": -8.5079, "大": -5.4677, "厦": -10.3656}
EMIT_S = {"网": -8.3321, "易": -8.6896, "杭": -10.0613, "研": -10.7109, "大": -5.3369, "厦": -11.6020}

EMIT_PROB = {"B": EMIT_B, "M": EMIT_M, "E": EMIT_E, "S": EMIT_S}


def viterbi_decode(text: str) -> tuple[float, list[str], dict[str, float]]:
    """Viterbi 动态规划：返回最优路径得分、最优 BMES 标签序列、以及末字各状态得分。"""
    scores = {
        state: START_PROB[state] + EMIT_PROB[state].get(text[0], NEG_INF)
        for state in STATES
    }
    paths = {state: [state] for state in STATES}

    for char in text[1:]:
        next_scores: dict[str, float] = {}
        next_paths: dict[str, list[str]] = {}

        for curr_state in STATES:
            emit_score = EMIT_PROB[curr_state].get(char, NEG_INF)
            best_score = NEG_INF
            best_prev = ALLOWED_PREV_STATES[curr_state][0]

            for prev_state in ALLOWED_PREV_STATES[curr_state]:
                trans_score = TRANS_PROB[prev_state].get(curr_state, NEG_INF)
                candidate = scores[prev_state] + trans_score + emit_score
                if candidate > best_score:
                    best_score = candidate
                    best_prev = prev_state

            next_scores[curr_state] = best_score
            next_paths[curr_state] = paths[best_prev] + [curr_state]

        scores, paths = next_scores, next_paths

    # 最后一个字只能落在词尾 E 或单字 S
    end_state = "E" if scores["E"] >= scores["S"] else "S"
    return scores[end_state], paths[end_state], scores


def tags_to_words(text: str, tags: list[str]) -> list[str]:
    """根据 BMES 标签把原字符串切分成词列表。"""
    words: list[str] = []
    word_start = 0

    for i, tag in enumerate(tags):
        if tag == "B":
            word_start = i
        elif tag == "E":
            words.append(text[word_start : i + 1])
        elif tag == "S":
            words.append(text[i])
    return words


for text in ("杭研", "网易杭研大厦"):
    best_score, tags, final_scores = viterbi_decode(text)
    segmented = " / ".join(tags_to_words(text, tags))
    print(f"输入: {text}")
    print(f"  最优标签: {tags} (对数概率 = {best_score:.4f})")
    print(f"  切分结果: {segmented}")

    if text == "杭研":
        e_score, s_score = final_scores["E"], final_scores["S"]
        ratio = math.exp(e_score - s_score)
        print(f"  对比: B->E ({e_score:.4f}) vs S->S ({s_score:.4f}), 概率比约 {ratio:.1f} 倍")
```

点开运行结果能看到一个有意思的反差：单看 `"杭研"` 时，HMM 切出了 `"杭研"`；但如果把整段 `"网易杭研大厦"` 直接丢给纯 HMM，它反而会切歪成 `"网易 / 杭 / 研大厦"`。词典 DAG 负责吃掉确定的已知词，HMM 只处理夹在中间的未登录单字，两者的边界非常清晰。

## 外围延伸

在这套核心机制之外，`jieba` 的其余功能也都保持了同样的简洁：

- **全模式与搜索引擎模式**：同一张 DAG，不做 DP 直接吐出所有成词边就是全模式（[`__cut_all`](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py#L198-L224)）；为了兼顾搜索召回率与准确性，[`cut_for_search`](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py#L338-L355) 先跑精确模式消歧，再对长词滑一遍 2-gram 和 3-gram 查同一张词典，就能把 `"长江大桥"` 拆出 `"长江"` 和 `"大桥"`，同时避开全模式里的跨界错词 `"市长"`。
- **词性标注**：[`dict.txt`](https://github.com/fxsjy/jieba/blob/master/jieba/dict.txt) 第三列自带词性，已知词直接查表；未登录词扩展成 256 个 `(BMES, 词性)` 联合状态后，[`posseg/viterbi.py`](https://github.com/fxsjy/jieba/blob/master/jieba/posseg/viterbi.py#L25-L34) 用集合交集 `&`（上一时刻可达状态 $\cap$ 当前汉字在 [`char_state_tab.py`](https://github.com/fxsjy/jieba/blob/master/jieba/posseg/char_state_tab.py) 里出现过的状态），把 `"杭研"` 这一步的转移计算从 $256 \times 256 = 65{,}536$ 次压到了 210 次。
- **关键词提取**：[`tfidf.py`](https://github.com/fxsjy/jieba/blob/master/jieba/analyse/tfidf.py#L75-L116) 查静态 [`idf.txt`](https://github.com/fxsjy/jieba/blob/master/jieba/analyse/idf.txt) 算权，未收录的新词直接用整张表的中位数 `median_idf` 兜底；[`textrank.py`](https://github.com/fxsjy/jieba/blob/master/jieba/analyse/textrank.py#L13-L54) 则不靠外部语料，用 `span = 5` 的滑动窗口把实词连成共现图，跑 10 轮带权 PageRank。

---

写完这篇，我顺手把这套“前缀词典 + DAG + DP + 搜索引擎模式”搬进了这个静态博客。按下 `⌘K`（或者点右上角的搜索图标），你现在就可以直接用这套 15 年前的古法数据结构离线搜索本站所有文章，输入框下面能实时看到它把你的查询切成了哪些词。
