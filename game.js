(function () {
  "use strict";

  const MODULES = {
    power: {
      key: "power",
      code: "ATK",
      mark: "+1",
      name: "火力模块",
      bonus: "攻击 +1",
      short: "A",
    },
    multi: {
      key: "multi",
      code: "VOL",
      mark: "+N",
      name: "增殖模块",
      bonus: "弹幕 +1",
      short: "V",
    },
    chariot: {
      key: "chariot",
      code: "DRV",
      mark: "T",
      name: "战车模块",
      bonus: "充能 +1",
      short: "T",
    },
    wild: {
      key: "wild",
      code: "???",
      mark: "?",
      name: "未知模块",
      bonus: "自动补位",
      short: "?",
    },
  };

  const TYPE_NAMES = {
    power: "火力",
    multi: "增殖",
    chariot: "战车",
  };

  const ENEMY_NAMES = [
    "拾荒者 MK-I",
    "脉冲猎犬",
    "装甲收割机",
    "轨道监工",
    "终端守卫",
  ];

  const elements = {
    zoneLabel: byId("zoneLabel"),
    roundLabel: byId("roundLabel"),
    threatLabel: byId("threatLabel"),
    statusCode: byId("statusCode"),
    scoreValue: byId("scoreValue"),
    highScoreValue: byId("highScoreValue"),
    attackValue: byId("attackValue"),
    shotsValue: byId("shotsValue"),
    chariotValue: byId("chariotValue"),
    chargeText: byId("chargeText"),
    chargeCells: byId("chargeCells"),
    combatLog: byId("combatLog"),
    enemyTag: byId("enemyTag"),
    enemyName: byId("enemyName"),
    weaknessLabel: byId("weaknessLabel"),
    healthFill: byId("healthFill"),
    healthText: byId("healthText"),
    enemyWrap: byId("enemyWrap"),
    damageNumber: byId("damageNumber"),
    projectileLayer: byId("projectileLayer"),
    phaseLabel: byId("phaseLabel"),
    beltShell: byId("beltShell"),
    moduleBelt: byId("moduleBelt"),
    selectionRail: document.querySelector(".selection-rail"),
    leftButton: byId("leftButton"),
    spinButton: byId("spinButton"),
    rightButton: byId("rightButton"),
    playerUnit: byId("playerUnit"),
    instructionText: byId("instructionText"),
    comboMultiplier: byId("comboMultiplier"),
    comboType: byId("comboType"),
    comboName: byId("comboName"),
    comboDescription: byId("comboDescription"),
    rewardAttack: byId("rewardAttack"),
    rewardShots: byId("rewardShots"),
    rewardCharge: byId("rewardCharge"),
    damageEstimate: byId("damageEstimate"),
    windowOptions: byId("windowOptions"),
    resetButton: byId("resetButton"),
    toast: byId("toast"),
  };

  let timers = [];
  let toastTimer = null;
  let state = createInitialState();

  function byId(id) {
    return document.getElementById(id);
  }

  function createInitialState() {
    return {
      zone: 1,
      round: 1,
      phase: "ready",
      attack: 1,
      shots: 1,
      chariotCharge: 0,
      chariotLevel: 0,
      score: 0,
      highScore: readHighScore(),
      belt: Array(5).fill(null),
      selection: 1,
      weakness: randomCoreType(),
      enemyMaxHp: 36,
      enemyHp: 36,
      logs: [{ code: "SYS", text: "战斗系统上线，等待首轮模块" }],
    };
  }

  function readHighScore() {
    try {
      return Number(localStorage.getItem("strafe-slot-high-score")) || 0;
    } catch (_error) {
      return 0;
    }
  }

  function saveHighScore() {
    try {
      localStorage.setItem("strafe-slot-high-score", String(state.highScore));
    } catch (_error) {
      return;
    }
  }

  function randomCoreType() {
    return ["power", "multi", "chariot"][Math.floor(Math.random() * 3)];
  }

  function randomModule() {
    const roll = Math.random();
    if (roll < 0.08) return MODULES.wild;
    if (roll < 0.39) return MODULES.power;
    if (roll < 0.7) return MODULES.multi;
    return MODULES.chariot;
  }

  function generateBelt() {
    const belt = Array.from({ length: 5 }, randomModule);
    const chance = Math.random();

    if (chance < 0.12) {
      const start = Math.floor(Math.random() * 3);
      const type = MODULES[randomCoreType()];
      belt.splice(start, 3, type, type, type);
    } else if (chance < 0.42) {
      const first = Math.floor(Math.random() * 4);
      belt[first + 1] = belt[first].key === "wild" ? MODULES[randomCoreType()] : belt[first];
    }

    return belt;
  }

  function queueTimer(callback, delay) {
    const timer = window.setTimeout(callback, delay);
    timers.push(timer);
    return timer;
  }

  function clearTimers() {
    timers.forEach(window.clearTimeout);
    timers = [];
  }

  function evaluateWindow(start) {
    const selected = state.belt.slice(start, start + 3).filter(Boolean);
    if (selected.length !== 3) return emptyEvaluation();

    const rawCounts = { power: 0, multi: 0, chariot: 0 };
    let wildCount = 0;

    selected.forEach((module) => {
      if (module.key === "wild") wildCount += 1;
      else rawCounts[module.key] += 1;
    });

    let wildTarget = state.weakness;
    const rankedTypes = Object.keys(rawCounts).sort((a, b) => {
      const countDifference = rawCounts[b] - rawCounts[a];
      if (countDifference !== 0) return countDifference;
      if (a === state.weakness) return -1;
      if (b === state.weakness) return 1;
      return 0;
    });

    if (rankedTypes.length && rawCounts[rankedTypes[0]] > 0) {
      wildTarget = rankedTypes[0];
    }

    const counts = { ...rawCounts };
    counts[wildTarget] += wildCount;
    const maxCount = Math.max(counts.power, counts.multi, counts.chariot);
    const multiplier = maxCount === 3 ? 3 : maxCount === 2 ? 2 : 1;
    const dominant = Object.keys(counts).find((key) => counts[key] === maxCount) || "power";
    const rewards = {
      attack: counts.power * multiplier,
      shots: counts.multi * multiplier,
      charge: counts.chariot * multiplier,
    };
    const projectedAttack = state.attack + rewards.attack;
    const projectedShots = state.shots + rewards.shots;
    const weaknessHits = counts[state.weakness];
    const weaknessBonus = weaknessHits > 0 ? 1 + weaknessHits * 0.15 : 1;
    const futureCharge = state.chariotCharge + rewards.charge;
    const unlocks = Math.floor(futureCharge / 6);
    const specialDamage = unlocks > 0 ? 10 + (state.chariotLevel + unlocks) * 4 : 0;
    const damage = Math.max(
      1,
      Math.round((projectedAttack * projectedShots + specialDamage) * weaknessBonus)
    );

    let name = "多线构筑";
    let type = "稳定成长";
    let description = "三种能力同步成长，收益稳定并保留后续转型空间。";

    if (multiplier === 2) {
      name = `${TYPE_NAMES[dominant]}二连`;
      type = "倍率组合";
      description = `相同模块触发 x2，快速强化${TYPE_NAMES[dominant]}路线。`;
    } else if (multiplier === 3) {
      name = `${TYPE_NAMES[dominant]}三连`;
      type = "高收益组合";
      description = `三连触发 x3，本轮${TYPE_NAMES[dominant]}收益大幅提高。`;
    }

    if (wildCount > 0) {
      description += ` 未知模块将补为${TYPE_NAMES[wildTarget]}。`;
    }

    if (weaknessHits > 0) {
      description += ` 命中敌方${TYPE_NAMES[state.weakness]}弱点。`;
    }

    return {
      selected,
      counts,
      wildCount,
      wildTarget,
      multiplier,
      dominant,
      rewards,
      damage,
      unlocks,
      name,
      type,
      description,
    };
  }

  function emptyEvaluation() {
    return {
      selected: [],
      counts: { power: 0, multi: 0, chariot: 0 },
      wildCount: 0,
      wildTarget: "power",
      multiplier: 1,
      dominant: "power",
      rewards: { attack: 0, shots: 0, charge: 0 },
      damage: 0,
      unlocks: 0,
      name: "模块未装载",
      type: "等待轮盘",
      description: "每轮从 5 个随机模块中选择连续 3 个，构筑本局成长路线。",
    };
  }

  function spin() {
    if (state.phase !== "ready") return;

    state.phase = "spinning";
    state.selection = 1;
    render();
    announce("轮盘启动，正在生成 5 个能力模块");

    let ticks = 0;
    const spinInterval = window.setInterval(() => {
      state.belt = Array.from({ length: 5 }, randomModule);
      renderBelt();
      ticks += 1;
      if (ticks >= 12) {
        window.clearInterval(spinInterval);
        state.belt = generateBelt();
        state.phase = "selecting";
        render();
        addLog("RNG", "轮盘停止，横移选择 3 个模块");
        announce("轮盘停止。使用左右键选择组合，然后确认开火");
      }
    }, 95);

    timers.push(spinInterval);
  }

  function moveSelection(direction) {
    if (state.phase !== "selecting") return;
    const next = Math.max(0, Math.min(2, state.selection + direction));
    if (next === state.selection) {
      pulseToast(direction < 0 ? "已经到最左侧" : "已经到最右侧");
      return;
    }
    state.selection = next;
    render();
  }

  function selectWindow(start) {
    if (state.phase !== "selecting") return;
    state.selection = start;
    render();
  }

  function fire() {
    if (state.phase !== "selecting") return;

    const result = evaluateWindow(state.selection);
    state.phase = "resolving";
    render();
    animateLock();

    queueTimer(() => {
      state.attack += result.rewards.attack;
      state.shots += result.rewards.shots;
      state.chariotCharge += result.rewards.charge;

      let unlocked = 0;
      while (state.chariotCharge >= 6) {
        state.chariotCharge -= 6;
        state.chariotLevel += 1;
        unlocked += 1;
      }

      animateShot(Math.min(state.shots, 11));
      elements.playerUnit.classList.add("is-firing");
      queueTimer(() => elements.playerUnit.classList.remove("is-firing"), 330);

      if (unlocked > 0) {
        pulseToast(`战车能力升级至 LV.${state.chariotLevel}`);
      }
    }, 300);

    queueTimer(() => {
      const actualDamage = Math.min(result.damage, state.enemyHp);
      state.enemyHp -= result.damage;
      state.score += actualDamage * 10 + (result.multiplier - 1) * 100;
      state.highScore = Math.max(state.highScore, state.score);
      saveHighScore();
      showDamage(result.damage);
      addLog("HIT", `${result.name}造成 ${result.damage} 点伤害`);
      render();
    }, 720);

    queueTimer(() => {
      if (state.enemyHp <= 0) {
        resolveVictory(result);
      } else {
        state.round += 1;
        state.phase = "ready";
        state.belt = Array(5).fill(null);
        state.selection = 1;
        render();
        announce("攻击完成。启动下一轮轮盘");
      }
    }, 1450);
  }

  function resolveVictory(result) {
    state.score += 500 + state.zone * 120;
    state.highScore = Math.max(state.highScore, state.score);
    saveHighScore();
    addLog("K.O", `${ENEMY_NAMES[(state.zone - 1) % ENEMY_NAMES.length]} 已摧毁`);
    pulseToast(`战区 ${String(state.zone).padStart(2, "0")} 清除`);
    state.zone += 1;
    state.round += 1;
    state.enemyMaxHp = Math.round(32 + state.zone * 16 + Math.pow(state.zone, 1.35) * 4);
    state.enemyHp = state.enemyMaxHp;
    state.weakness = randomCoreType();
    state.phase = "ready";
    state.belt = Array(5).fill(null);
    state.selection = 1;
    render();
    announce(`${result.name}摧毁目标。新敌人已进入战区`);
  }

  function animateLock() {
    const cards = elements.moduleBelt.querySelectorAll(".module-card.is-selected");
    cards.forEach((card, index) => {
      queueTimer(() => card.classList.add("is-resolving"), index * 90);
    });
  }

  function animateShot(count) {
    elements.projectileLayer.innerHTML = "";
    for (let index = 0; index < count; index += 1) {
      const projectile = document.createElement("span");
      const center = (count - 1) / 2;
      const drift = (index - center) * 11;
      projectile.className = "projectile";
      projectile.style.setProperty("--drift", `${drift}px`);
      projectile.style.animationDelay = `${Math.abs(index - center) * 22}ms`;
      elements.projectileLayer.appendChild(projectile);
    }
    queueTimer(() => {
      elements.projectileLayer.innerHTML = "";
    }, 900);
  }

  function showDamage(amount) {
    elements.enemyWrap.classList.remove("is-hit");
    elements.damageNumber.classList.remove("is-visible");
    void elements.enemyWrap.offsetWidth;
    elements.damageNumber.textContent = `-${amount}`;
    elements.enemyWrap.classList.add("is-hit");
    elements.damageNumber.classList.add("is-visible");
    queueTimer(() => {
      elements.enemyWrap.classList.remove("is-hit");
      elements.damageNumber.classList.remove("is-visible");
    }, 780);
  }

  function addLog(code, text) {
    state.logs.unshift({ code, text });
    state.logs = state.logs.slice(0, 5);
  }

  function announce(text) {
    elements.instructionText.textContent = text;
  }

  function pulseToast(text) {
    window.clearTimeout(toastTimer);
    elements.toast.classList.remove("is-visible");
    elements.toast.textContent = text;
    void elements.toast.offsetWidth;
    elements.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove("is-visible");
    }, 2200);
  }

  function resetGame() {
    clearTimers();
    state = createInitialState();
    render();
    pulseToast("战局已重置");
    queueTimer(spin, 550);
  }

  function phaseText() {
    if (state.phase === "spinning") return "随机生成中";
    if (state.phase === "selecting") return "横移选择";
    if (state.phase === "resolving") return "组合结算";
    return "等待启动";
  }

  function statusText() {
    if (state.phase === "spinning") return "转动";
    if (state.phase === "selecting") return "决策";
    if (state.phase === "resolving") return "开火";
    return "待命";
  }

  function render() {
    renderHeader();
    renderStats();
    renderEnemy();
    renderBelt();
    renderDecision();
    renderControls();
    renderLog();
  }

  function renderHeader() {
    elements.zoneLabel.textContent = String(state.zone).padStart(2, "0");
    elements.roundLabel.textContent = String(state.round).padStart(2, "0");
    elements.threatLabel.textContent = state.zone < 3 ? "常规" : state.zone < 6 ? "升级" : "高危";
    elements.statusCode.textContent = statusText();
  }

  function renderStats() {
    elements.scoreValue.textContent = String(state.score).padStart(6, "0");
    elements.highScoreValue.textContent = String(state.highScore).padStart(6, "0");
    elements.attackValue.textContent = state.attack;
    elements.shotsValue.textContent = state.shots;
    elements.chariotValue.textContent = state.chariotLevel > 0 ? `LV.${state.chariotLevel}` : "未解锁";
    elements.chargeText.textContent = `${state.chariotCharge} / 6`;
    elements.chargeCells.innerHTML = Array.from({ length: 6 }, (_, index) => {
      return `<span class="${index < state.chariotCharge ? "is-filled" : ""}"></span>`;
    }).join("");
  }

  function renderEnemy() {
    elements.enemyName.textContent = ENEMY_NAMES[(state.zone - 1) % ENEMY_NAMES.length];
    elements.enemyTag.textContent = state.zone % 5 === 0 ? "区域统领" : "拦截单位";
    elements.weaknessLabel.textContent = TYPE_NAMES[state.weakness];
    elements.healthText.textContent = `${Math.max(0, state.enemyHp)} / ${state.enemyMaxHp}`;
    const ratio = Math.max(0, state.enemyHp / state.enemyMaxHp);
    elements.healthFill.style.transform = `scaleX(${ratio})`;
  }

  function renderBelt() {
    elements.beltShell.classList.toggle("is-spinning", state.phase === "spinning");
    elements.selectionRail.style.setProperty("--selection", state.selection);

    elements.moduleBelt.innerHTML = state.belt
      .map((module, index) => {
        const selected = index >= state.selection && index < state.selection + 3;
        if (!module) {
          return `
            <div class="module-card is-placeholder ${selected ? "is-selected" : ""}" aria-label="空模块槽">
              <span class="module-code">NULL</span>
              <span class="module-mark">-</span>
              <span><span class="module-name">等待模块</span><span class="module-bonus">未装载</span></span>
            </div>`;
        }

        return `
          <div class="module-card ${selected ? "is-selected" : ""}" data-type="${module.key}" aria-label="${module.name}，${module.bonus}">
            <span class="module-code">${module.code}</span>
            <span class="module-mark">${module.mark}</span>
            <span><span class="module-name">${module.name}</span><span class="module-bonus">${module.bonus}</span></span>
          </div>`;
      })
      .join("");
  }

  function renderDecision() {
    const result = evaluateWindow(state.selection);
    elements.comboMultiplier.textContent = `x${result.multiplier}`;
    elements.comboType.textContent = result.type;
    elements.comboName.textContent = result.name;
    elements.comboDescription.textContent = result.description;
    elements.rewardAttack.textContent = `+${result.rewards.attack}`;
    elements.rewardShots.textContent = `+${result.rewards.shots}`;
    elements.rewardCharge.textContent = `+${result.rewards.charge}`;
    elements.damageEstimate.textContent = result.damage;

    elements.windowOptions.innerHTML = [0, 1, 2]
      .map((start) => {
        const option = evaluateWindow(start);
        const codes = state.belt
          .slice(start, start + 3)
          .map((module) => (module ? module.short : "-"))
          .join("  ");
        const active = state.selection === start;
        const disabled = state.phase !== "selecting";
        return `
          <button class="window-option ${active ? "is-active" : ""}" type="button" data-window="${start}" ${disabled ? "disabled" : ""}>
            <span>${String.fromCharCode(65 + start)}</span>
            <span class="option-codes">${codes}</span>
            <span class="option-multi">x${option.multiplier}</span>
          </button>`;
      })
      .join("");

    elements.windowOptions.querySelectorAll("[data-window]").forEach((button) => {
      button.addEventListener("click", () => selectWindow(Number(button.dataset.window)));
    });
  }

  function renderControls() {
    const isSelecting = state.phase === "selecting";
    const isReady = state.phase === "ready";
    const spinKicker = elements.spinButton.querySelector(".button-kicker");
    const spinLabel = elements.spinButton.querySelector("strong");
    elements.phaseLabel.textContent = phaseText();
    elements.leftButton.disabled = !isSelecting || state.selection === 0;
    elements.rightButton.disabled = !isSelecting || state.selection === 2;
    elements.spinButton.disabled = !isReady && !isSelecting;
    elements.spinButton.classList.toggle("is-ready", isReady);

    if (state.phase === "spinning") {
      spinKicker.textContent = "模块生成中";
      spinLabel.textContent = "ROLL";
    } else if (state.phase === "selecting") {
      spinKicker.textContent = "锁定当前组合";
      spinLabel.textContent = "FIRE";
    } else if (state.phase === "resolving") {
      spinKicker.textContent = "组合已锁定";
      spinLabel.textContent = "FIRE";
    } else {
      spinKicker.textContent = "启动轮盘";
      spinLabel.textContent = "SPIN";
    }

    if (state.phase === "ready") {
      elements.instructionText.textContent = "启动轮盘，生成下一组能力模块";
    } else if (state.phase === "spinning") {
      elements.instructionText.textContent = "随机模块正在进入运输带";
    } else if (state.phase === "selecting") {
      elements.instructionText.textContent = "左右横移装载框，选择连续 3 个模块";
    } else {
      elements.instructionText.textContent = "组合已锁定，战车正在开火";
    }
  }

  function renderLog() {
    elements.combatLog.innerHTML = state.logs
      .map((item) => `<li><span>${item.code}</span><div>${item.text}</div></li>`)
      .join("");
  }

  elements.leftButton.addEventListener("click", () => moveSelection(-1));
  elements.rightButton.addEventListener("click", () => moveSelection(1));
  elements.spinButton.addEventListener("click", () => {
    if (state.phase === "ready") spin();
    else if (state.phase === "selecting") fire();
  });
  elements.resetButton.addEventListener("click", resetGame);

  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowleft", "arrowright", " ", "enter"].includes(key)) {
      event.preventDefault();
    }
    if (key === "arrowleft" || key === "a") moveSelection(-1);
    if (key === "arrowright" || key === "d") moveSelection(1);
    if (key === " " || key === "enter") fire();
    if (key === "r") spin();
  });

  render();
  queueTimer(spin, 650);
})();
