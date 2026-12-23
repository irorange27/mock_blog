---
title: 建立 LLM 后训练的学习动力学框架：从 Weighted NLL 到 A-K-G 分解
date: 2026-12-23 11:21:21
categories: '技术'
tags:
  - LLMs
  - 后训练
  - 学习动力学
  - DPO
  - RLVR
  - 持续学习
description: '从 Weighted NLL 这一共同梯度结构出发，经一阶近似与 A-K-G 分解建立 LLM 后训练的学习动力学框架，并用于分析挤压效应、DPO 似然下降、RLVR 负梯度与持续学习遗忘。'
draft: false
---

后训练是大语言模型必要的一环。在这个阶段，我们有着丰富的训练算法，这些方法是否存在一个共同的数学结构呢？

尽管这些方法在实现方式和训练目标上各有不同，但有人发现，从梯度的角度来看，许多方法都可以归结于共同的一个数学结构：weighted negative log-likelihood。

围绕这个观察，可以从最基本的 SFT 出发，围绕一个很基本的问题：**模型在一个训练样本上更新一步，它在另一个观测样本上的预测概率会怎么变化？**，建立一套分析后训练过程的**学习动力学框架**，用来理解、预测乃至主动干预大语言模型在后训练过程中的行为。

这篇文章整理自我和 GPT 的一轮推导讨论，核心框架来自 Yi Ren 和 Danica J. Sutherland 的 [Learning Dynamics of LLM Finetuning（ICLR 2025 Outstanding Paper）](https://arxiv.org/abs/2407.10490)。

## 一、引入观察者

与其一开始分析整个训练过程，不如把镜头拉近到**一次更新、两个样本**：

- **Updating example $u$**：这一步实际拿来做梯度更新的训练样本。
- **Observing example $o$**：我们想观察其预测变化的样本，它不一定参与训练。

比如拿「`2 + 3` 等于多少？→ `5`」更新一步，然后同时去看另外几个回答的概率怎么变：

| 角色 | Prompt | Response | 对应现象 |
| --- | --- | --- | --- |
| Updating $u$ | 2 + 3 等于多少？ | 5 | 自身概率上升：拟合 |
| Observing 1 | 3 + 2 等于多少？ | 5 | 相关未见样本上升：泛化 |
| Observing 2 | 法国的首都是哪里？ | 巴黎 | 无关任务下降：遗忘 |
| Observing 3 | 2 + 3 等于多少？ | 6 | 错误回答上升：错误强化 |

把这种变化记作对数概率差：

$$
\Delta_t(o \leftarrow u) = \log \pi_{\theta_{t+1}}(y_o \mid x_o) - \log \pi_{\theta_t}(y_o \mid x_o) \tag{1}
$$

## 二、一阶近似：用梯度内积描述样本间影响

先做最简单的近似：拿最基础的 SFT 损失走一步 SGD，再对观测样本的对数概率做一阶泰勒展开。

这么做之后，式 (1) 会化成两个梯度向量 $g_o$、$g_u$ 的内积（$\gamma$ 为二者夹角，$\eta$ 为学习率）：

$$
\Delta_t(o \leftarrow u) \approx \eta \, g_o^\top g_u = \eta \|g_o\| \|g_u\| \cos\gamma \tag{2}
$$

其中 $g_u = \nabla_\theta \log \pi_{\theta_t}(y_u \mid x_u)$、$g_o = \nabla_\theta \log \pi_{\theta_t}(y_o \mid x_o)$ 分别是两个样本在当前参数 $\theta_t$ 下的梯度。

::fold{title="展开推导：从 SFT 损失到梯度内积（式 (2)）"}
样本 $u$ 的 NLL 损失为：

$$
\mathcal{L}_u(\theta) = -\log \pi_\theta(y_u \mid x_u)
$$

对 $\theta$ 求梯度，再用学习率为 $\eta$ 的 SGD 更新一步，参数改变量 $\Delta\theta = \theta_{t+1} - \theta_t$ 为：

$$
\Delta\theta = -\eta \nabla_\theta \mathcal{L}_u(\theta_t) = \eta \nabla_\theta \log \pi_{\theta_t}(y_u \mid x_u)
$$

把函数 $F(\theta) = \log \pi_\theta(y_o \mid x_o)$ 在 $\theta_t$ 处做一阶泰勒展开（忽略 $\|\Delta\theta\|^2$ 及更高阶项）：

$$
\log \pi_{\theta_t + \Delta\theta}(y_o \mid x_o) \approx \log \pi_{\theta_t}(y_o \mid x_o) + \nabla_\theta \log \pi_{\theta_t}(y_o \mid x_o)^\top \Delta\theta
$$

两边同时减去 $\log \pi_{\theta_t}(y_o \mid x_o)$，左边就是式 (1) 的 $\Delta_t(o \leftarrow u)$：

$$
\Delta_t(o \leftarrow u) \approx \nabla_\theta \log \pi_{\theta_t}(y_o \mid x_o)^\top \Delta\theta
$$

代入前面的 $\Delta\theta$，令 $g_u = \nabla_\theta \log \pi_{\theta_t}(y_u \mid x_u)$、$g_o = \nabla_\theta \log \pi_{\theta_t}(y_o \mid x_o)$，再用内积公式 $a^\top b = \|a\| \|b\| \cos\gamma$，即得式 (2)。
::

::important{title="到这一步的三条直觉"}
- 只要参数共享，学习一个样本就天然会牵动其他样本。
- 决定局部迁移方向的是梯度内积 $g_o^\top g_u$，而不是语义像不像。
- 泛化（$>0$）、无关（$=0$）和遗忘（$<0$）是同一个数学对象的三种符号。
::

## 三、A-K-G 分解：拆解信号、参数传递与 Softmax

式 (2) 已经够直观，但对于几十亿参数的模型，$g_o^\top g_u$ 还是个黑箱。

这里的做法是：**先聚焦到单个 token 的预测，顺着前向传播（Transformer → LM Head → Softmax）把这一步更新拆成三段**：

- **训练信号 $f_u = e_{y_u} - p_u$**：训练样本 $u$ 在词表空间施加的更新方向（「力」），由训练目标的 one-hot 向量 $e_{y_u}$ 和模型当前概率 $p_u$ 决定。
- **参数传递 $K_t(o, u) = J_o J_u^\top$**：这股力穿过共享参数后，对观测样本 $o$ 的 logits 产生了什么作用，取决于网络结构与当前参数 $\theta_t$（$J_o, J_u$ 为 logits 对参数的 Jacobian）。
- **观测端归一化 $A_o = I - \mathbf{1} p_o^\top$**：Softmax 把 logits 的变化重新分配成对数概率变化，取决于观测端当前的概率分布 $p_o$（$\mathbf{1}$ 为全 1 向量）。

把这三段乘起来，式 (1) 在单个 token 上写成：

$$
\Delta \log p_o \approx \eta \, A_o K_t(o, u) f_u \tag{3}
$$

::note{title="与原论文的记号对应"}
式 (3) 对应 [Learning Dynamics of LLM Finetuning](https://arxiv.org/pdf/2407.10490) 中 Proposition 1 的 **A-K-G 分解**。原文记损失梯度为 $G$，这里取 $f = -G$，让它直接指向参数更新方向。
::

::fold{title="展开推导：训练信号 fᵤ 与传递核 Kₜ(o, u)（式 (3a)、式 (3b)）"}
先设前向传播为 $x \xrightarrow{\text{Transformer}} h_\theta(x) \xrightarrow{W} z_\theta(x) \xrightarrow{\text{Softmax}} p_\theta(x)$，其中 $h \in \mathbb{R}^d$ 为末层隐藏状态，$W \in \mathbb{R}^{V \times d}$ 为 LM Head，$z, p \in \mathbb{R}^V$ 为 logits 和概率分布，$V$ 为词表大小。

目标 token 为 $y_u$ 时，交叉熵对 logits 的导数为 $\frac{\partial \mathcal{L}_u}{\partial z_u} = p_u - e_{y_u}$。取负号定义更新方向的信号向量：

$$
f_u = -\frac{\partial \mathcal{L}_u}{\partial z_u} = e_{y_u} - p_u \tag{3a}
$$

例如当前分布是 $p_u = [0.7, 0.2, 0.1]^\top$、目标为第二个 token，则 $f_u = [-0.7, +0.8, -0.1]^\top$：拉高正确项，压低其余项，尤其是模型最笃定的错误项。

再定义 logits 关于全部参数的 Jacobian 矩阵 $J_u = \frac{\partial z_\theta(x_u)}{\partial \theta} \in \mathbb{R}^{V \times P}$。由链式法则得参数更新 $\Delta\theta = \eta J_u^\top f_u$。对 $z_\theta(x_o)$ 做一阶展开并代入 $\Delta\theta$：

$$
\Delta z_o \approx J_o \Delta\theta = \eta \, J_o J_u^\top f_u = \eta \, K_t(o, u) f_u \tag{3b}
$$

其中 $K_t(o, u) = J_o J_u^\top \in \mathbb{R}^{V \times V}$。
::

::note{title="什么是 NTK 与 eNTK？"}
在一阶线性化近似下，NTK 衡量「沿输入 $u$ 更新参数一下，会如何影响输入 $o$ 的输出」。经典理论常在无限宽随机初始化极限下研究静态 NTK；加上 **Empirical（经验）** 一词，意思是**不取无限宽极限，直接用模型当前时刻 $\theta_t$ 的有限参数算 $J_o J_u^\top$**。因此 $K_t(o, u)$ 会随训练步 $t$ 变化。
::

::fold{title="展开推导：从 Softmax 定义到矩阵 Aₒ（式 (3c)）"}
式 (3b) 给出的是 $\Delta z_o$，而我们需要 $\Delta \log p_o$。从 Softmax 定义出发：

$$
p_{o,i} = \frac{e^{z_{o,i}}}{\sum_{j=1}^V e^{z_{o,j}}}
$$

两边取自然对数：

$$
\log p_{o,i} = z_{o,i} - \log \sum_{j=1}^V e^{z_{o,j}}
$$

对第 $k$ 个 logit $z_{o,k}$ 求偏导。第一项为 Kronecker delta $\delta_{ik}$（$i = k$ 时为 $1$，否则为 $0$）；第二项由链式法则得：

$$
\frac{\partial}{\partial z_{o,k}} \log \sum_{j=1}^V e^{z_{o,j}} = \frac{e^{z_{o,k}}}{\sum_{j=1}^V e^{z_{o,j}}} = p_{o,k}
$$

于是 $\frac{\partial \log p_{o,i}}{\partial z_{o,k}} = \delta_{ik} - p_{o,k}$。由一阶全微分近似：

$$
\Delta \log p_{o,i} \approx \sum_{k=1}^V (\delta_{ik} - p_{o,k}) \Delta z_{o,k} = \Delta z_{o,i} - \sum_{k=1}^V p_{o,k} \Delta z_{o,k}
$$

因为 $\sum_k p_{o,k} \Delta z_{o,k} = p_o^\top \Delta z_o$ 是与 $i$ 无关的标量，令 $\mathbf{1} = [1, \dots, 1]^\top \in \mathbb{R}^V$，竖着拼成向量即得：

$$
\Delta \log p_o \approx (I - \mathbf{1} p_o^\top) \Delta z_o = A_o \Delta z_o \tag{3c}
$$

将式 (3b) 代入式 (3c)（其中 $f_u$ 由式 (3a) 定义），即得到核心方程式 (3)。
::

### 特例：冻结 Backbone 只更新 LM Head

$K_t(o, u)$ 是 $V \times V$ 的矩阵，直接算太贵。设 $h_o, h_u \in \mathbb{R}^d$ 分别是样本 $o$ 与 $u$ 的末层隐藏状态向量。如果我们先冻结 Transformer backbone，只更新输出层 $W$，式 (3) 会退化成一个只靠前向传播就能估计的式子：

$$
\Delta \log p_o(y_o) \approx \eta (h_o^\top h_u) (e_{y_o} - p_o)^\top (e_{y_u} - p_u) \tag{4}
$$

这里第一项 $h_o^\top h_u$ 是两个样本在模型内部的表征相似度；第二项 $f_o^\top f_u = (e_{y_o} - p_o)^\top (e_{y_u} - p_u)$ 是两个样本**预测残差向量**的内积，衡量它们想把词表分布往同一个方向调还是反方向调。

这也直接说明：**只按 embedding 相似度（$h_o^\top h_u$）筛数据是不够的**。表征很像但调整方向相反时，反而会产生强干扰。

::fold{title="展开推导：冻结 Backbone 只更新 LM Head（式 (4a) 与式 (4)）"}
由 $z_u = W h_u$ 和式 (3a)，损失对 $W$ 的梯度为 $\frac{\partial \mathcal{L}_u}{\partial W} = -f_u h_u^\top$，因此 $\Delta W = \eta f_u h_u^\top$。作用到样本 $o$ 上：

$$
\Delta z_o = \Delta W h_o = \eta f_u (h_u^\top h_o) = \eta (h_o^\top h_u) f_u
$$

对比式 (3b)，传递核退化为：

$$
K_t(o, u) = (h_o^\top h_u) I \tag{4a}
$$

将式 (4a) 代入核心方程式 (3)，得到 $\Delta \log p_o \approx \eta (h_o^\top h_u) A_o f_u$。只取目标 token $y_o$ 这一分量（左乘 $e_{y_o}^\top$），利用 $A_o = I - \mathbf{1} p_o^\top$、$e_{y_o}^\top \mathbf{1} = 1$ 和式 (3a) 的 $f_o = e_{y_o} - p_o$：

$$
e_{y_o}^\top A_o f_u = e_{y_o}^\top (I - \mathbf{1} p_o^\top) f_u = (e_{y_o}^\top - p_o^\top) f_u = f_o^\top f_u
$$

代回即得式 (4)。此外把第二项展开为 $\mathbb{1}[y_o = y_u] - p_o(y_u) - p_u(y_o) + p_o^\top p_u$，仅需两次前向传播就能计算。
::

如果整个 Transformer backbone 也参与训练，除了 LM Head 这条直接路径外，还会多出一条穿过内部表征的间接路径。跨语言、跨词汇迁移（比如英文数学数据带动中文数学能力）主要靠那条间接路径，详见 [Learning Dynamics of Continual Learning](https://joshua-ren.github.io/learning-dynamics-cl/)。

## 四、Weighted NLL：推广到 DPO、RLVR 与 OPD

前面一直拿 SFT 举例。这套分析能否推广到 DPO、RLVR、Unlearning 与 OPD？

只要某算法在当前步的梯度能写成若干更新项的加权和 $-\sum_i w_i \nabla_\theta \log \pi_{\theta_t}(y_i \mid x_i)$（例如 DPO 中 chosen 与 rejected 两项，或 GRPO 中一组采样轨迹），就可以对每一项分别套用式 (3) 再线性叠加：

$$
\Delta \log p_o \approx \eta \, A_o \sum_i K_t(o, i) \, w_i (e_{y_i} - p_i) \tag{5}
$$

| 算法 | 更新权重 $w_i$ | 说明 |
| --- | ---: | --- |
| SFT | $1$ | $\mathcal{L} = -\log \pi_\theta(y \mid x)$ |
| DPO Chosen | $+c$ | $c = \beta \sigma(-\beta m) > 0$，$m$ 为偏好差距 |
| DPO Rejected | $-c$ | 与 Chosen 构成一正一负两股力 |
| RLVR / 简化 GRPO | $A_i$ | 优势函数；完整 GRPO 另含 clip、比率与 KL 正则 |
| GA Unlearning | $-1$ | 遗忘目标损失 $+\log \pi_\theta(y_f \mid x_f)$ |
| Reverse-KL OPD（采样估计） | $\log \pi_T - \log \pi_\theta$ | 教师更认可的 token 取正权（详见 [arXiv:2611.08016](https://arxiv.org/abs/2611.08016)） |

::fold{title="为什么构造代理损失时要加 stop-gradient（sg）？"}
这里的权重 $w_i(\theta_t)$ 本身可能依赖当前参数。如果想把它反写成求导后正好等于 $-\sum_i w_i \nabla_\theta \log \pi_\theta$ 的代理损失，不能直接写 $-\sum_i w_i(\theta) \log \pi_\theta$，因为乘积法则求导会多出一项：

$$
\nabla_\theta \bigl(-w_i(\theta) \log \pi_\theta\bigr) = -w_i(\theta) \nabla_\theta \log \pi_\theta - \underbrace{\bigl(\nabla_\theta w_i(\theta)\bigr) \log \pi_\theta}_{\text{实际更新中不存在}}
$$

**stop-gradient（停梯度）** 算子 $\operatorname{sg}(\cdot)$ 的作用是前向保留数值、反向把梯度置零（等价于 PyTorch 的 `.detach()`）。写成 $\mathcal{L}_{\text{surrogate}} = -\sum_i \operatorname{sg}(w_i) \log \pi_\theta(y_i \mid x_i)$ 后，多余项就被去掉了。
::

::tip
这种统一只发生在**单步梯度层面**。各算法的采样分布、数据覆盖和长期收敛行为依然不同。
::

## 五、典型现象：挤压效应、DPO 似然下降与遗忘

### 5.1 挤压效应：惩罚错误答案，正确答案反而下降

代入上述理论公式，看一个只有三个候选 token 的例子。设当前分布为 $p = [0.80, 0.15, 0.05]^\top$：A（80%）是模型最笃定的回答，B（15%）是我们希望学会的正确答案，C（5%）是要惩罚的错误答案。

现在只惩罚 C（$w = -1$），并假设只更新 LM Head 且 $\|h\| = 1$。算出来 logits 的变化是 $\Delta z = \eta [0.80, 0.15, -0.95]^\top$：**A 和 B 的 logit 都涨了**。

但过完 Softmax 归一化之后，B 的概率**反而掉了**：

| 步长 $\eta$ | 更新后概率 $[p_A, p_B, p_C]$ | B 的一阶预测 $\Delta \log p_B$ | B 的精确变化 $\Delta \log p_B$ |
| ---: | --- | ---: | ---: |
| 0.1 | $[81.42\%, 14.31\%, 4.27\%]$ | $-0.047$ | $-0.047$ |
| 0.3 | $[83.95\%, 12.95\%, 3.10\%]$ | $-0.140$ | $-0.147$ |
| 0.5 | $[86.09\%, 11.66\%, 2.24\%]$ | $-0.233$ | $-0.252$ |
| 1.0 | $[90.19\%, 8.83\%, 0.98\%]$ | $-0.465$ | $-0.530$ |

原因在于 Softmax 的「共同扣减项」$p^\top \Delta z = 0.615\eta$：B 的 logit 只涨了 $0.15\eta$，跑不赢平均涨幅。

::fold{title="展开推导：挤压效应的一般门槛（式 (6)）"}
惩罚任意 token $k$ 时，由式 (3a) 和式 (3b)（取 $K = I$）得 $\Delta z = \eta(p - e_k)$，于是 $p^\top \Delta z = \eta(\|p\|_2^2 - p_k)$。代入式 (3c)，对任意 $i \neq k$ 有：

$$
\Delta \log p_i \approx \eta \left(p_i - \|p\|_2^2 + p_k\right) \tag{6}
$$

所以 token $i$ 想在这步惩罚里涨概率，必须满足 $p_i > \|p\|_2^2 - p_k$。本例中门槛为 $0.665 - 0.05 = 0.615$，只有 A（$0.80$）达标。
::

::warning{title="实际启发"}
惩罚错误答案释放出来的概率质量，不会自动流向你想要的正确答案，往往只是进一步集中到了头部原本就强势的 token 上。
::

### 5.2 DPO：偏好差距在涨，Chosen 概率却在掉

由第四节的权重和式 (2)，DPO 单步更新 $\Delta\theta = \eta c(g_+ - g_-)$ 给出：

- $\Delta \log \pi_+ \approx \eta c (\|g_+\|^2 - g_+^\top g_-)$
- $\Delta \log \pi_- \approx \eta c (g_-^\top g_+ - \|g_-\|^2)$

只要 $\|g_+\|^2 < g_+^\top g_- < \|g_-\|^2$（例如分别取 $1$、$1.5$、$4$），两边对数概率就会**同时下降**（$-0.5\eta c$ 和 $-2.5\eta c$），但偏好差距的变化 $\Delta m \approx \eta c \|g_+ - g_-\|^2 = 2\eta c \ge 0$ 依然在稳稳增加。

### 5.3 RLVR / GRPO 与持续学习

同样的梯度内积视角还能直接解释另外两件事：

- **RLVR / GRPO 的连带伤害**：一道数学题的错误轨迹，往往前面大半截推导都是对的，只在最后算错。对整条错误轨迹的所有 token 统一施加负梯度，会连带压低共享的正确推理模式，即 [arXiv:2505.18830](https://arxiv.org/abs/2505.18830) 讨论的 **Lazy Likelihood Displacement**。后续的 [Token Hidden Reward（arXiv:2510.03669）](https://arxiv.org/abs/2510.03669) 用 $C_i = w_i g_{\mathrm{correct}}^\top g_i$ 度量单个 token 对正确解法的贡献，来调控探索与利用。
- **持续学习的两种遗忘**：累积影响 $\sum_t \eta_t g_{A,t}^\top g_{B,t}$ 里，负作用分为两类（见 [Learning Dynamics of Continual Learning](https://joshua-ren.github.io/learning-dynamics-cl/)）。**Collision（碰撞）** 是少数高冲突大能量更新导致准确率骤降，可以靠过滤缓解；**Erosion（侵蚀）** 是大量微弱负作用长期累积造成行为漂移，光靠按幅度过滤拦不住。

## 延伸方向

这篇先把单步主线走通。顺着这套理论公式继续往外推，还有四个值得单独聊的话题：

- **多样本系统与数据配比**：把梯度拼成 Gram 矩阵 $M_t = G_t G_t^\top$，研究如何把数据配比转成带约束的局部优化问题。
- **优化器与非平稳性**：本文基于 SGD；AdamW 的预条件与动量会改变更新几何，且长期训练中 $M_t$ 本身也在变化。
- **低成本估计**：大模型上算不动完整的 $K_t$ 或 $M_t$，需要前向近似、随机投影或 LoRA 子空间估计。
- **序列级叠加与在线反馈**：完整回复是所有 token 对的双重求和，而在 RLVR / OPD 里，每步更新又会改变下一轮采样分布。

### 参考阅读

- Yi Ren, Danica J. Sutherland, *Learning Dynamics of LLM Finetuning*（ICLR 2025 Outstanding Paper）：[arXiv:2407.10490](https://arxiv.org/abs/2407.10490)
- Wenlong Deng et al., *On the Effect of Negative Gradient in Group Relative Deep Reinforcement Optimization*：[arXiv:2505.18830](https://arxiv.org/abs/2505.18830)
- Wenlong Deng et al., *Token Hidden Reward: Steering Exploration-Exploitation in Group Relative Deep Reinforcement Learning*：[arXiv:2510.03669](https://arxiv.org/abs/2510.03669)
- Guan Zhe Hong et al., *Learning Dynamics of On-Policy Distillation*：[arXiv:2611.08016](https://arxiv.org/abs/2611.08016)
- *Learning Dynamics of Continual Learning* 项目主页：[joshua-ren.github.io/learning-dynamics-cl](https://joshua-ren.github.io/learning-dynamics-cl/)
