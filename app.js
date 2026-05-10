// 高考择校参考系统 - 推荐算法与页面逻辑（真实数据版）

const TIER_NAMES = { reach: "冲", stable: "稳", safety: "保" };

// 科类中文映射
const CATEGORY_LABELS = {
  physics: "普通类(物理)",
  history: "普通类(历史)",
  sports: "体育类",
  design: "美术与设计类",
  music: "音乐类",
  dance: "舞蹈类",
  calligraphy: "书法类",
  broadcast: "播音与主持类",
  directing: "表(导)演类",
  editing: "广播电视编导类",
};

// ========== 工具函数 ==========

function getUnivById(id) {
  return DATA.universities.find(u => u.id === id);
}

function getUnivByCode(code) {
  return DATA.universities.find(u => u.code === code);
}

// ========== 概率计算 ==========

function calcAdmitProbability(studentRank, history) {
  if (!history || history.length === 0) return 0;
  const ranks = history.map(h => h.minRank).filter(r => r > 0);
  if (ranks.length === 0) return 0;

  const sorted = [...ranks].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const equivRank = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const ratio = studentRank / equivRank;
  const prob = 100 / (1 + Math.exp(4.5 * (ratio - 1.0)));
  return Math.max(3, Math.min(99.5, prob));
}

const MIN_PROB = 5;

function classifyTier(prob) {
  if (prob < 35) return "reach";
  if (prob <= 65) return "stable";
  return "safety";
}

// ========== 排位查询 ==========

function lookupRankFromTable(score, table) {
  if (!table || table.length === 0) return null;
  const sorted = [...table].sort((a, b) => b.score - a.score);
  for (const row of sorted) {
    if (score === row.score) return { score, rank: row.rank };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const hi = sorted[i], lo = sorted[i + 1];
    if (score < hi.score && score > lo.score) {
      const ratio = (hi.score - score) / (hi.score - lo.score);
      const rank = Math.round(hi.rank + ratio * (lo.rank - hi.rank));
      return { score, rank };
    }
  }
  if (score >= sorted[0].score) return { score, rank: sorted[0].rank };
  if (score <= sorted[sorted.length - 1].score) return { score, rank: sorted[sorted.length - 1].rank };
  return null;
}

function lookupRankMultiYear(score, province, category) {
  const years = [2024, 2023, 2022];
  const weights = [0.5, 0.3, 0.2];
  const ranksByYear = [];

  for (let i = 0; i < years.length; i++) {
    const key = `${province}_${category}_${years[i]}`;
    const table = DATA.scoreRankByYear && DATA.scoreRankByYear[key];
    if (table) {
      const result = lookupRankFromTable(score, table);
      if (result) ranksByYear.push({ year: years[i], rank: result.rank, weight: weights[i] });
    }
  }

  if (ranksByYear.length === 0) return null;

  const totalWeight = ranksByYear.reduce((s, r) => s + r.weight, 0);
  const neutralRank = Math.round(ranksByYear.reduce((s, r) => s + r.rank * r.weight, 0) / totalWeight);
  const optimisticRank = Math.min(...ranksByYear.map(r => r.rank));
  const conservativeRank = Math.round(Math.max(...ranksByYear.map(r => r.rank)) * 1.05);

  return {
    optimistic: optimisticRank,
    neutral: neutralRank,
    conservative: conservativeRank,
    estimated: true,
    yearsUsed: ranksByYear.map(r => r.year),
  };
}

// ========== 线差法 ==========

function calcAdmitProbabilityByScoreDiff(studentScore, controlLine, history) {
  if (!history || history.length === 0) return 0;
  const studentDiff = studentScore - controlLine;
  if (studentDiff <= 0) return 2;

  const diffs = history.map(h => h.minScore - controlLine).filter(d => d > 0);
  if (diffs.length === 0) return 0;

  const sorted = [...diffs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const equivDiff = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const ratio = studentDiff / equivDiff;
  const prob = 100 / (1 + Math.exp(5 * (1.0 - ratio)));
  return Math.max(3, Math.min(97, prob));
}

function calcCombinedProbability(studentRank, studentScore, controlLine, history, rankEstimated) {
  const probByRank = calcAdmitProbability(studentRank, history);
  const probByDiff = calcAdmitProbabilityByScoreDiff(studentScore, controlLine, history);

  if (rankEstimated) {
    return probByRank * 0.35 + probByDiff * 0.65;
  } else {
    return probByRank * 0.7 + probByDiff * 0.3;
  }
}

// ========== 省控线 ==========

function getControlLine(province, category, year) {
  const lines = DATA.controlLines || [];
  const y = year || 2024;
  const line = lines.find(l => l.province === province && l.category === category && l.batch === "本科批" && l.year === y);
  if (line) return line.score;
  // 回退到任意年份
  const fallback = lines.find(l => l.province === province && l.category === category && l.batch === "本科批");
  return fallback ? fallback.score : 442;
}

// ========== 建议生成 ==========

function generateStudentAdvice(univ, prob) {
  const tips = [];
  const tier = classifyTier(prob);
  if (univ.levels.includes("985")) tips.push("🏫 985院校，学术氛围浓厚，科研资源丰富");
  else if (univ.levels.includes("211")) tips.push("🏫 211院校，教学质量有保障");
  else if (univ.levels.includes("双一流")) tips.push("🏫 双一流院校，学科实力突出");
  if (tier === "reach") tips.push("⚡ 冲刺院校，录取有难度，建议控制冲刺比例不超过30%");
  else if (tier === "safety") tips.push("✅ 保底院校，录取较稳，注意专业是否感兴趣");
  return tips.join("\n") || "综合推荐，可结合个人兴趣进一步了解";
}

function generateParentAdvice(univ, prob, group) {
  const tips = [];
  const tier = classifyTier(prob);
  if (univ.levels.length) tips.push(`🏛️ 院校层级：${univ.levels.join("/")}`);
  else tips.push("📋 省属/普通院校，性价比需结合专业评估");
  // 从admission数据推断招生趋势
  const adm = group.admission;
  if (adm.length >= 2) {
    const latest = adm[0], prev = adm[1];
    const planChange = latest.plan - prev.plan;
    if (planChange < -5) tips.push(`📉 近年缩招${Math.abs(planChange)}人，竞争加剧`);
    else if (planChange > 5) tips.push(`📈 近年扩招${planChange}人，机会增加`);
  }
  if (tier === "reach") tips.push("⚠️ 录取风险较高，建议作为冲刺选项");
  else if (tier === "safety") tips.push("🛡️ 录取概率高，可做保底");
  return tips.join("\n");
}

// ========== 核心推荐 ==========

function runRecommendation(province, category, totalScore, provinceRank, interest, preferredCities, viewRole) {
  const interestList = interest ? interest.split(",").map(s => s.trim()).filter(Boolean) : [];
  const cityList = preferredCities ? preferredCities.split(",").map(s => s.trim()).filter(Boolean) : [];

  // 排位处理
  let rankEstimated = false;
  let effectiveRank = provinceRank;
  let rankRange = null;

  if (!effectiveRank || effectiveRank <= 0) {
    const rankInfo = lookupRankMultiYear(totalScore, province, category);
    if (rankInfo) {
      effectiveRank = rankInfo.neutral;
      rankRange = { optimistic: rankInfo.optimistic, neutral: rankInfo.neutral, conservative: rankInfo.conservative };
      rankEstimated = true;
    } else {
      effectiveRank = Math.max(100, Math.round(800000 * Math.pow(0.993, totalScore - 400)));
      rankRange = { optimistic: Math.round(effectiveRank * 0.85), neutral: effectiveRank, conservative: Math.round(effectiveRank * 1.1) };
      rankEstimated = true;
    }
  }

  const controlLine = getControlLine(province, category);
  const results = [];

  for (const group of DATA.groups) {
    if (group.category !== category) continue;

    const history = group.admission;
    if (!history || history.length === 0) continue;

    // 综合概率
    const prob = calcCombinedProbability(effectiveRank, totalScore, controlLine, history, rankEstimated);
    if (prob < MIN_PROB) continue;

    const tier = classifyTier(prob);
    const univ = getUnivById(group.univId);
    if (!univ) continue;

    // 兴趣匹配 - 用院校名和专业组代码匹配
    let interestMatch = false;
    if (interestList.length === 0) {
      interestMatch = true;
    } else {
      for (const il of interestList) {
        if (univ.name.includes(il) || il.includes(univ.name)) { interestMatch = true; break; }
      }
    }
    if (interestList.length > 0 && !interestMatch) continue;

    // 匹配度评分
    let matchScore = prob * 0.5;
    if (interestMatch) matchScore += 20;
    if (univ.levels.includes("985")) matchScore += 10;
    else if (univ.levels.includes("211")) matchScore += 7;
    else if (univ.levels.includes("双一流")) matchScore += 5;

    // 城市偏好（用院校名中的城市关键词匹配）
    let cityMatch = false;
    if (cityList.length > 0) {
      for (const city of cityList) {
        if (univ.name.includes(city)) { cityMatch = true; break; }
      }
      if (cityMatch) matchScore += 15;
      else matchScore -= 5;
    }

    // 风险标签
    const riskTags = [];
    if (history.length >= 2) {
      const planChange = history[0].plan - history[1].plan;
      if (planChange < -5) riskTags.push(`缩招${Math.abs(planChange)}人`);
      else if (planChange > 5) riskTags.push(`扩招${planChange}人`);
    }

    const latest = history[0]; // admission已按年份倒序

    results.push({
      group, univ, tier, prob: Math.round(prob * 10) / 10,
      matchScore: Math.round(matchScore * 10) / 10,
      latestScore: latest.minScore, latestRank: latest.minRank,
      history, riskTags, cityMatch,
      studentAdvice: generateStudentAdvice(univ, prob),
      parentAdvice: generateParentAdvice(univ, prob, group),
      scoreDiff: totalScore - latest.minScore,
    });
  }

  // ========== 冲稳保比例调控 ==========
  let reach = results.filter(r => r.tier === "reach");
  let stable = results.filter(r => r.tier === "stable");
  let safety = results.filter(r => r.tier === "safety");

  const total = results.length;
  const targetReach = Math.max(2, Math.round(total * 0.25));
  const targetSafety = Math.max(2, Math.round(total * 0.2));
  const targetStable = total - targetReach - targetSafety;

  while (safety.length > targetSafety + 1 && safety.length > 2) {
    safety.sort((a, b) => a.prob - b.prob);
    const item = safety.shift();
    item.tier = "stable";
    stable.push(item);
  }

  reach.sort((a, b) => b.prob - a.prob);
  while (reach.length > targetReach + 1 && reach.length > 2) {
    const item = reach.pop();
    item.tier = "stable";
    stable.push(item);
  }

  while (stable.length < targetStable && reach.length > 2) {
    const item = reach.pop();
    item.tier = "stable";
    stable.push(item);
  }

  while (stable.length < targetStable && safety.length > 2) {
    const item = safety.shift();
    item.tier = "stable";
    stable.push(item);
  }

  while (safety.length < 2 && stable.length > 2) {
    const item = stable.pop();
    item.tier = "safety";
    safety.push(item);
  }

  const tierOrder = { reach: 0, stable: 1, safety: 2 };
  const allResults = [...reach, ...stable, ...safety];
  allResults.sort((a, b) => tierOrder[a.tier] !== tierOrder[b.tier]
    ? tierOrder[a.tier] - tierOrder[b.tier]
    : b.prob - a.prob);

  return {
    items: allResults,
    meta: {
      effectiveRank,
      rankEstimated,
      rankRange,
      controlLine,
      cityList,
      mode: rankEstimated ? "分数估算模式" : "排位精准模式",
    },
  };
}

// ========== 页面渲染 ==========

function showPage(pageId) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.getElementById(pageId).classList.add("active");
  window.scrollTo(0, 0);
}

function renderIndex() {
  // 省份选择（目前只有广东）
  const provinceSelect = document.getElementById("province");
  DATA.regions.forEach(r => {
    const opt = document.createElement("option");
    opt.value = r.code;
    opt.textContent = r.name;
    if (r.code === "44") opt.selected = true;
    provinceSelect.appendChild(opt);
  });
}

function addTag(text) {
  const input = document.getElementById("interest");
  const current = input.value.trim();
  input.value = current && !current.endsWith(",") ? current + "," + text : current + text;
}

function addCity(text) {
  const input = document.getElementById("preferred_cities");
  const current = input.value.trim();
  input.value = current && !current.endsWith(",") ? current + "," + text : current + text;
}

function lookupAndHint() {
  const score = parseInt(document.getElementById("total_score").value);
  const province = document.getElementById("province").value;
  const category = document.getElementById("category").value;
  if (!score) return;
  const rankInfo = lookupRankMultiYear(score, province, category);
  const hint = document.getElementById("rank-hint");
  const modeHint = document.getElementById("mode-hint");
  const modeText = document.getElementById("mode-hint-text");
  if (rankInfo) {
    const rangeText = rankInfo.optimistic !== rankInfo.conservative
      ? `（乐观 ${rankInfo.optimistic.toLocaleString()} ~ 保守 ${rankInfo.conservative.toLocaleString()}，中性 ${rankInfo.neutral.toLocaleString()}）`
      : `约 ${rankInfo.neutral.toLocaleString()}`;
    hint.textContent = `${score}分近3年排位区间 ${rangeText}`;
    hint.style.color = "#2563eb";
  }
  const rankInput = document.getElementById("province_rank");
  if (!rankInput.value) {
    modeHint.style.display = "flex";
    if (rankInfo) {
      modeText.textContent = `未填排位，将根据${score}分及近3年数据估算排位约 ${rankInfo.neutral.toLocaleString()}（乐观${rankInfo.optimistic.toLocaleString()}~保守${rankInfo.conservative.toLocaleString()}），同时采用「线差法」辅助推荐`;
    } else {
      modeText.textContent = `未填排位且无历史排位数据，将采用「线差法」推荐（基于分数与省控线分差），结果仅供参考`;
    }
  } else {
    modeHint.style.display = "none";
  }
}

function doRecommend() {
  const province = document.getElementById("province").value;
  const category = document.getElementById("category").value;
  const totalScore = parseInt(document.getElementById("total_score").value);
  const provinceRankInput = document.getElementById("province_rank").value;
  const provinceRank = provinceRankInput ? parseInt(provinceRankInput) : 0;
  const interest = document.getElementById("interest").value;
  const preferredCities = document.getElementById("preferred_cities").value;
  const viewRole = document.querySelector('input[name="view_role"]:checked')?.value || "both";

  if (!totalScore) { alert("请填写总分"); return; }

  const { items, meta } = runRecommendation(province, category, totalScore, provinceRank, interest, preferredCities, viewRole);
  renderResults(province, category, totalScore, provinceRank || meta.effectiveRank, viewRole, items, meta);
  showPage("page-results");
}

function renderResults(province, category, totalScore, provinceRank, viewRole, results, meta) {
  const provName = DATA.regions.find(r => r.code === province)?.name || province;
  const catName = CATEGORY_LABELS[category] || category;

  const reach = results.filter(r => r.tier === "reach");
  const stable = results.filter(r => r.tier === "stable");
  const safety = results.filter(r => r.tier === "safety");

  const modeNotice = meta && meta.rankEstimated
    ? `<div class="mode-notice">
        <span class="mode-badge">💡 ${meta.mode}</span>
        排位由 ${totalScore} 分结合近3年数据估算为中位 ${meta.effectiveRank.toLocaleString()} 位
        ${meta.rankRange ? `（乐观 ${meta.rankRange.optimistic.toLocaleString()} ~ 保守 ${meta.rankRange.conservative.toLocaleString()}）` : ''}，
        同时采用「线差法」辅助推荐。
      </div>`
    : '';

  const rankDisplay = meta && meta.rankEstimated
    ? `<span class="value highlight">${meta.effectiveRank.toLocaleString()}</span><small class="est-tag">估算</small>`
    : `<span class="value highlight">${provinceRank.toLocaleString()}</span>`;

  const cityDisplay = meta && meta.cityList && meta.cityList.length > 0
    ? `<div class="summary-item"><span class="label">偏好城市</span><span class="value">${meta.cityList.join("、")}</span></div>`
    : '';

  document.getElementById("results-body").innerHTML = `
    ${modeNotice}
    <div class="summary-card">
      <h2>📊 考生信息摘要</h2>
      <div class="summary-grid">
        <div class="summary-item"><span class="label">省份</span><span class="value">${provName}</span></div>
        <div class="summary-item"><span class="label">科类</span><span class="value">${catName}</span></div>
        <div class="summary-item"><span class="label">总分</span><span class="value highlight">${totalScore}</span></div>
        <div class="summary-item"><span class="label">排位</span>${rankDisplay}</div>
        <div class="summary-item"><span class="label">匹配院校组数</span><span class="value">${results.length}</span></div>
        ${cityDisplay}
      </div>
      <div class="disclaimer">⚠️ 数据来源：广东省教育考试院2022-2024年本科投档情况，经程序从官方PDF提取，可能存在OCR误差，请以考试院公布数据为准</div>
    </div>

    <div class="tier-overview">
      <div class="tier-stat reach-stat"><div class="tier-icon">🚀</div><div class="tier-num">${reach.length}</div><div class="tier-label">冲</div></div>
      <div class="tier-stat stable-stat"><div class="tier-icon">✅</div><div class="tier-num">${stable.length}</div><div class="tier-label">稳</div></div>
      <div class="tier-stat safety-stat"><div class="tier-icon">🛡️</div><div class="tier-num">${safety.length}</div><div class="tier-label">保</div></div>
    </div>

    ${renderTierSection("🚀 冲刺院校", "reach-section", reach, viewRole)}
    ${renderTierSection("✅ 稳妥院校", "stable-section", stable, viewRole)}
    ${renderTierSection("🛡️ 保底院校", "safety-section", safety, viewRole)}

    <div class="back-section">
      <button class="btn-secondary" onclick="showPage('page-index')">← 返回重新填写</button>
    </div>
  `;
}

function renderTierSection(title, cssClass, items, viewRole) {
  if (items.length === 0) return `<div class="tier-section ${cssClass}"><h2 class="tier-title">${title}</h2><div class="empty-msg">暂无该梯度推荐</div></div>`;
  return `<div class="tier-section ${cssClass}">
    <h2 class="tier-title">${title} <small>（${items.length}个专业组）</small></h2>
    ${items.map(r => renderCard(r, viewRole)).join("")}
  </div>`;
}

function renderCard(r, viewRole) {
  const levelsHtml = r.univ.levels.map(l => `<span class="level-tag ${l}">${l}</span>`).join("");
  const riskHtml = r.riskTags.map(t => `<span class="risk-tag">⚠️ ${t}</span>`).join(" ");
  const tierClass = r.tier;
  const cityTag = r.cityMatch ? '<span class="city-match-tag">🏙️ 偏好城市</span>' : '';

  let adviceHtml = "";
  if (viewRole === "both" || viewRole === "student") {
    adviceHtml += `<div class="advice-section student-advice"><div class="advice-title">👨‍🎓 学生视角</div><div class="advice-content">${r.studentAdvice.replace(/\n/g, "<br>")}</div></div>`;
  }
  if (viewRole === "both" || viewRole === "parent") {
    adviceHtml += `<div class="advice-section parent-advice"><div class="advice-title">👨‍👩‍👧 家长视角</div><div class="advice-content">${r.parentAdvice.replace(/\n/g, "<br>")}</div></div>`;
  }

  const scoreDiffTag = r.scoreDiff !== undefined
    ? (r.scoreDiff >= 0
      ? `<span class="score-diff positive">↑超线${r.scoreDiff}分</span>`
      : `<span class="score-diff negative">↓差${Math.abs(r.scoreDiff)}分</span>`)
    : '';

  // 历年分数趋势
  const histHtml = r.history.map(h =>
    `<span class="hist-year">${h.year}: ${h.minScore}分/${h.minRank > 0 ? h.minRank.toLocaleString() + '位' : '-'}</span>`
  ).join(" ");

  return `<div class="rec-card" onclick="showDetail(${r.group.id})">
    <div class="rec-header">
      <div class="rec-univ"><span class="rec-name">${r.univ.name}</span>${levelsHtml}</div>
      <div class="rec-prob ${tierClass}">录取概率 ${r.prob}%</div>
    </div>
    <div class="rec-body">
      <div class="rec-meta">
        <span>📂 专业组 ${r.group.groupCode}</span>
        <span>📉 2024最低 ${r.latestRank.toLocaleString()} 位</span>
        ${scoreDiffTag}
        ${cityTag}
      </div>
      <div class="rec-hist">${histHtml}</div>
      ${riskHtml ? `<div class="risk-tags">${riskHtml}</div>` : ""}
    </div>
    ${adviceHtml}
  </div>`;
}

function showDetail(groupId) {
  const group = DATA.groups.find(g => g.id === groupId);
  if (!group) return;
  const univ = getUnivById(group.univId);
  const history = group.admission || [];

  const levelsHtml = univ.levels.map(l => `<span class="level-tag ${l}">${l}</span>`).join("");

  document.getElementById("detail-body").innerHTML = `
    <div class="detail-card">
      <div class="detail-header">
        <h1>${univ.name}</h1>
        <div class="level-tags">${levelsHtml}
          <span class="level-tag public">公办</span>
        </div>
      </div>
      <div class="detail-info-grid">
        <div class="info-item"><span class="info-label">🏷️ 院校代码</span><span class="info-value">${univ.code}</span></div>
        <div class="info-item"><span class="info-label">📂 专业组</span><span class="info-value">${group.groupCode}</span></div>
        <div class="info-item"><span class="info-label">📚 科类</span><span class="info-value">${CATEGORY_LABELS[group.category] || group.category}</span></div>
        ${group.admission[0] ? `<div class="info-item"><span class="info-label">🎓 招生计划</span><span class="info-value">${group.admission[0].plan}人</span></div>` : ''}
      </div>
    </div>

    <div class="section-card">
      <h2>📊 历年录取数据</h2>
      <div class="major-table-wrap"><table class="major-table">
        <thead><tr><th>年份</th><th>招生计划</th><th>最低分</th><th>最低排位</th></tr></thead>
        <tbody>${history.map(h => `<tr>
          <td><strong>${h.year}</strong></td>
          <td>${h.plan}人</td>
          <td><strong>${h.minScore}</strong></td>
          <td>${h.minRank > 0 ? h.minRank.toLocaleString() : '-'}</td>
        </tr>`).join("")}</tbody>
      </table></div>
    </div>

    <div class="back-section">
      <button class="btn-secondary" onclick="showPage('page-results')">← 返回推荐列表</button>
    </div>
  `;

  showPage("page-detail");
}

// ========== 初始化 ==========
document.addEventListener("DOMContentLoaded", () => {
  renderIndex();

  // 科类切换时更新排位提示
  document.getElementById("category").addEventListener("change", lookupAndHint);
  document.getElementById("total_score").addEventListener("input", lookupAndHint);
  document.getElementById("province_rank").addEventListener("input", () => {
    const modeHint = document.getElementById("mode-hint");
    if (document.getElementById("province_rank").value) {
      modeHint.style.display = "none";
    } else {
      lookupAndHint();
    }
  });
});
