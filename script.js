(function () {
  "use strict";

  var STORAGE_KEY = "redpacket-dont-shake-best-v1";
  var ROUND_TIME_MS = 20000;
  var MAX_TIME_MS = 24000;
  var GOLD_BONUS_MS = 800;
  var STUN_MS = 1100;
  var MAX_SPAWN_PER_FRAME = 3;

  var MULTIPLIER_RULES = [
    { combo: 18, value: 3 },
    { combo: 12, value: 2.5 },
    { combo: 7, value: 2 },
    { combo: 3, value: 1.5 },
    { combo: 0, value: 1 }
  ];

  var TITLE_RULES = [
    { min: 110, title: "财神附体" },
    { min: 75, title: "红包战神" },
    { min: 45, title: "群里显眼包" },
    { min: 20, title: "抢包小能手" },
    { min: -9999, title: "手稳新人" }
  ];

  var PACKET_TYPES = {
    normal: {
      className: "packet-normal",
      symbol: "¥",
      badge: "",
      ariaLabel: "普通红包",
      score: function () {
        return randomInt(1, 3);
      }
    },
    gold: {
      className: "packet-gold",
      symbol: "金",
      badge: "高值",
      ariaLabel: "金红包",
      score: function () {
        return 5;
      }
    },
    fake: {
      className: "packet-fake",
      symbol: "福",
      badge: "假",
      ariaLabel: "假红包",
      score: function () {
        return -2;
      }
    },
    bomb: {
      className: "packet-bomb",
      symbol: "爆",
      badge: "炸",
      ariaLabel: "炸包",
      score: function () {
        return -4;
      }
    }
  };

  var ui = {
    startScreen: document.getElementById("start-screen"),
    gameScreen: document.getElementById("game-screen"),
    resultScreen: document.getElementById("result-screen"),
    startBest: document.getElementById("start-best"),
    startBtn: document.getElementById("start-btn"),
    restartBtn: document.getElementById("restart-btn"),
    copyBtn: document.getElementById("copy-btn"),
    timeDisplay: document.getElementById("time-display"),
    scoreDisplay: document.getElementById("score-display"),
    comboDisplay: document.getElementById("combo-display"),
    multiplierDisplay: document.getElementById("multiplier-display"),
    comboFill: document.getElementById("combo-fill"),
    comboStage: document.getElementById("combo-stage"),
    field: document.getElementById("game-field"),
    freezeMask: document.getElementById("freeze-mask"),
    resultTitle: document.getElementById("result-title"),
    resultScore: document.getElementById("result-score"),
    resultBest: document.getElementById("result-best"),
    resultMaxCombo: document.getElementById("result-max-combo"),
    resultAccuracy: document.getElementById("result-accuracy"),
    shareText: document.getElementById("share-text"),
    toast: document.getElementById("toast")
  };

  var state = {
    phase: "start",
    score: 0,
    combo: 0,
    multiplier: 1,
    maxCombo: 0,
    timeLeftMs: ROUND_TIME_MS,
    bestScore: 0,
    goodClicks: 0,
    totalClicks: 0,
    packetIdSeed: 0,
    packets: [],
    loopId: 0,
    lastTs: 0,
    nextSpawnAt: 0,
    stunnedUntil: 0,
    toastTimer: 0
  };

  init();

  function init() {
    loadBestScore();
    bindEvents();
    updateStartBest();
    updateHud();
  }

  function bindEvents() {
    ui.startBtn.addEventListener("click", startGame);
    ui.restartBtn.addEventListener("click", startGame);
    ui.copyBtn.addEventListener("click", copyShareText);

    ui.field.addEventListener("pointerdown", function (event) {
      if (state.phase !== "playing") {
        return;
      }
      if (event.target !== ui.field) {
        return;
      }
      if (isStunned(performance.now())) {
        return;
      }
      onEmptyTap(event);
    });
  }

  function startGame() {
    switchScreen(ui.gameScreen);
    clearToast();
    clearPackets();
    resetRoundState();

    state.phase = "playing";
    state.lastTs = 0;
    state.nextSpawnAt = performance.now() + 460;
    state.loopId = requestAnimationFrame(gameLoop);
    updateHud();
  }

  function resetRoundState() {
    state.score = 0;
    state.combo = 0;
    state.multiplier = 1;
    state.maxCombo = 0;
    state.timeLeftMs = ROUND_TIME_MS;
    state.goodClicks = 0;
    state.totalClicks = 0;
    state.stunnedUntil = 0;
    ui.freezeMask.classList.remove("active");
    ui.field.classList.remove("stunned");
  }

  function gameLoop(ts) {
    if (state.phase !== "playing") {
      return;
    }

    if (!state.lastTs) {
      state.lastTs = ts;
    }

    var dt = Math.min(50, ts - state.lastTs);
    state.lastTs = ts;

    state.timeLeftMs -= dt;
    if (state.timeLeftMs <= 0) {
      state.timeLeftMs = 0;
      updateHud();
      endGame();
      return;
    }

    spawnPackets(ts);
    updatePackets(dt);
    updateStun(ts);
    updateHud();
    state.loopId = requestAnimationFrame(gameLoop);
  }

  function spawnPackets(ts) {
    var count = 0;
    while (ts >= state.nextSpawnAt && count < MAX_SPAWN_PER_FRAME) {
      createPacket();
      state.nextSpawnAt += nextSpawnInterval();
      count += 1;
    }
  }

  function nextSpawnInterval() {
    var urgency = 1 - state.timeLeftMs / ROUND_TIME_MS;
    var comboPressure = Math.min(0.3, state.combo * 0.012);
    var min = 220 - urgency * 60 - comboPressure * 90;
    var max = 520 - urgency * 130 - comboPressure * 110;
    return random(min, Math.max(min + 50, max));
  }

  function createPacket() {
    var packetType = pickPacketType();
    var cfg = PACKET_TYPES[packetType];
    var fieldWidth = ui.field.clientWidth;
    var size = randomInt(66, 92);
    var urgency = 1 - state.timeLeftMs / ROUND_TIME_MS;
    var speed = random(92, 162) + urgency * 95;
    var x = random(8, Math.max(8, fieldWidth - size - 8));
    var y = -size - 14;
    var id = ++state.packetIdSeed;
    var el = document.createElement("button");

    el.type = "button";
    el.className = "packet " + cfg.className;
    el.setAttribute("aria-label", cfg.ariaLabel);
    el.style.width = size + "px";
    el.style.height = Math.round(size * 1.08) + "px";
    el.innerHTML = '<span class="packet-symbol">' + cfg.symbol + "</span>";
    if (cfg.badge) {
      el.innerHTML += '<span class="packet-badge">' + cfg.badge + "</span>";
    }

    var packet = {
      id: id,
      type: packetType,
      scoreBase: cfg.score(),
      x: x,
      y: y,
      size: size,
      speed: speed,
      wobbleSeed: random(0, Math.PI * 2),
      wobbleAmp: random(2, 7),
      removed: false,
      el: el
    };

    renderPacket(packet);
    el.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      event.stopPropagation();
      onPacketTap(packet);
    });

    ui.field.appendChild(el);
    state.packets.push(packet);
  }

  function pickPacketType() {
    var urgency = 1 - state.timeLeftMs / ROUND_TIME_MS;
    var comboRisk = Math.min(18, Math.floor(state.combo / 2));
    var weights = [
      { type: "normal", weight: 56 - comboRisk * 0.9 },
      { type: "gold", weight: 15 + Math.floor(state.combo / 6) * 2 },
      { type: "fake", weight: 17 + comboRisk * 0.55 + urgency * 4 },
      { type: "bomb", weight: 12 + comboRisk * 0.45 + urgency * 6 }
    ];
    var total = 0;
    var i;
    for (i = 0; i < weights.length; i += 1) {
      weights[i].weight = Math.max(4, weights[i].weight);
      total += weights[i].weight;
    }

    var pick = random(0, total);
    var running = 0;
    for (i = 0; i < weights.length; i += 1) {
      running += weights[i].weight;
      if (pick <= running) {
        return weights[i].type;
      }
    }
    return "normal";
  }

  function updatePackets(dt) {
    var fieldHeight = ui.field.clientHeight;
    var i;

    for (i = state.packets.length - 1; i >= 0; i -= 1) {
      var packet = state.packets[i];
      if (packet.removed) {
        continue;
      }

      packet.y += packet.speed * (dt / 1000);
      packet.wobbleSeed += dt * 0.006;
      renderPacket(packet);

      if (packet.y >= fieldHeight + packet.size + 12) {
        removePacketByIndex(i, false);
      }
    }
  }

  function renderPacket(packet) {
    var wobbleX = Math.sin(packet.wobbleSeed) * packet.wobbleAmp;
    var wobbleR = Math.cos(packet.wobbleSeed * 0.9) * (packet.wobbleAmp * 0.6);
    packet.el.style.transform =
      "translate(" +
      (packet.x + wobbleX).toFixed(2) +
      "px, " +
      packet.y.toFixed(2) +
      "px) rotate(" +
      wobbleR.toFixed(2) +
      "deg)";
  }

  function onPacketTap(packet) {
    if (state.phase !== "playing" || packet.removed) {
      return;
    }

    var now = performance.now();
    if (isStunned(now)) {
      return;
    }

    state.totalClicks += 1;

    if (packet.type === "normal" || packet.type === "gold") {
      handleGoodPacket(packet);
    } else if (packet.type === "fake") {
      handleBadPacket(packet, -2, "假红包 -2", "bad");
    } else if (packet.type === "bomb") {
      handleBadPacket(packet, -4, "炸包 -4", "bad");
      applyStun(now);
      triggerShake();
      vibrate(20);
    }

    removePacketById(packet.id, true);
    updateHud();
  }

  function handleGoodPacket(packet) {
    state.goodClicks += 1;
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.multiplier = getMultiplier(state.combo);

    var addScore = Math.round(packet.scoreBase * state.multiplier);
    state.score += addScore;

    if (packet.type === "gold") {
      state.timeLeftMs = Math.min(MAX_TIME_MS, state.timeLeftMs + GOLD_BONUS_MS);
      showFloatText(packet, "+" + addScore + " +0.8s", "gold");
      vibrate(8);
    } else {
      showFloatText(packet, "+" + addScore, "good");
    }
  }

  function handleBadPacket(packet, scoreDelta, text, styleName) {
    state.score += scoreDelta;
    resetCombo();
    showFloatText(packet, text, styleName);
    vibrate(16);
  }

  function onEmptyTap(event) {
    state.totalClicks += 1;
    state.score -= 1;
    resetCombo();
    showFloatTextAt(event.clientX, event.clientY, "手抖 -1", "bad");
    updateHud();
  }

  function resetCombo() {
    state.combo = 0;
    state.multiplier = 1;
  }

  function getMultiplier(combo) {
    var i;
    for (i = 0; i < MULTIPLIER_RULES.length; i += 1) {
      if (combo >= MULTIPLIER_RULES[i].combo) {
        return MULTIPLIER_RULES[i].value;
      }
    }
    return 1;
  }

  function updateHud() {
    ui.timeDisplay.textContent = (state.timeLeftMs / 1000).toFixed(1);
    ui.scoreDisplay.textContent = String(state.score);
    ui.comboDisplay.textContent = String(state.combo);
    ui.multiplierDisplay.textContent = "x" + formatMultiplier(state.multiplier);
    updateComboMeter(state.combo);
  }

  function updateComboMeter(combo) {
    var stages = [0, 3, 7, 12, 18, 24];
    var labels = [
      "连击蓄力中",
      "手感升温",
      "火力全开",
      "封神节奏",
      "财神附体"
    ];
    var i;
    var stageIndex = 0;

    for (i = stages.length - 1; i >= 0; i -= 1) {
      if (combo >= stages[i]) {
        stageIndex = i;
        break;
      }
    }

    var floor = stages[stageIndex];
    var ceil = stages[Math.min(stages.length - 1, stageIndex + 1)];
    var progress;
    if (combo >= stages[stages.length - 1]) {
      progress = 100;
    } else {
      progress = ((combo - floor) / (ceil - floor)) * 100;
    }
    ui.comboFill.style.width = Math.max(0, Math.min(100, progress)) + "%";
    ui.comboStage.textContent = labels[Math.min(labels.length - 1, stageIndex)];
  }

  function formatMultiplier(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  function updateStun(now) {
    var stunned = isStunned(now);
    ui.freezeMask.classList.toggle("active", stunned);
    ui.field.classList.toggle("stunned", stunned);
  }

  function applyStun(now) {
    state.stunnedUntil = Math.max(state.stunnedUntil, now + STUN_MS);
    updateStun(now);
  }

  function isStunned(now) {
    return now < state.stunnedUntil;
  }

  function showFloatText(packet, text, styleName) {
    showFloatTextByPos(packet.x + packet.size / 2, packet.y + packet.size * 0.45, text, styleName);
  }

  function showFloatTextAt(clientX, clientY, text, styleName) {
    var rect = ui.field.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    showFloatTextByPos(x, y, text, styleName);
  }

  function showFloatTextByPos(x, y, text, styleName) {
    var el = document.createElement("div");
    el.className = "float-text " + styleName;
    el.textContent = text;
    el.style.left = x + "px";
    el.style.top = y + "px";
    ui.field.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }, 620);
  }

  function removePacketById(id, withPop) {
    var i;
    for (i = 0; i < state.packets.length; i += 1) {
      if (state.packets[i].id === id) {
        removePacketByIndex(i, withPop);
        return;
      }
    }
  }

  function removePacketByIndex(index, withPop) {
    if (index < 0 || index >= state.packets.length) {
      return;
    }
    var packet = state.packets[index];
    if (packet.removed) {
      return;
    }
    packet.removed = true;
    state.packets.splice(index, 1);

    if (!packet.el || !packet.el.parentNode) {
      return;
    }

    if (withPop) {
      packet.el.classList.add("pop");
      setTimeout(function () {
        if (packet.el.parentNode) {
          packet.el.parentNode.removeChild(packet.el);
        }
      }, 120);
    } else {
      packet.el.parentNode.removeChild(packet.el);
    }
  }

  function clearPackets() {
    var i;
    for (i = 0; i < state.packets.length; i += 1) {
      if (state.packets[i].el && state.packets[i].el.parentNode) {
        state.packets[i].el.parentNode.removeChild(state.packets[i].el);
      }
    }
    state.packets = [];
  }

  function endGame() {
    state.phase = "result";
    cancelAnimationFrame(state.loopId);
    state.loopId = 0;
    clearPackets();
    ui.freezeMask.classList.remove("active");
    ui.field.classList.remove("stunned");

    var accuracy = state.totalClicks > 0 ? Math.round((state.goodClicks / state.totalClicks) * 100) : 0;
    var title = scoreTitle(state.score);

    if (state.score > state.bestScore) {
      state.bestScore = state.score;
      saveBestScore();
    }

    ui.resultScore.textContent = String(state.score);
    ui.resultBest.textContent = String(state.bestScore);
    ui.resultMaxCombo.textContent = String(state.maxCombo);
    ui.resultAccuracy.textContent = accuracy + "%";
    ui.resultTitle.textContent = title;
    ui.shareText.value = buildShareText(state.score, state.maxCombo, accuracy, title);

    updateStartBest();
    switchScreen(ui.resultScreen);
  }

  function scoreTitle(score) {
    var i;
    for (i = 0; i < TITLE_RULES.length; i += 1) {
      if (score >= TITLE_RULES[i].min) {
        return TITLE_RULES[i].title;
      }
    }
    return "抢包新人";
  }

  function buildShareText(score, maxCombo, accuracy, title) {
    return "我在《红包手别抖》20秒抢到 " +
      score +
      " 分，最高连击 " +
      maxCombo +
      "，命中率 " +
      accuracy +
      "%，称号【" +
      title +
      "】。你敢来超我吗？";
  }

  function copyShareText() {
    var text = ui.shareText.value;
    if (!text) {
      showToast("暂无可复制内容");
      return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          showToast("已复制文案，发群开卷");
        },
        function () {
          fallbackCopy(text);
        }
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ok = false;
    ui.shareText.focus();
    ui.shareText.select();
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    if (ok) {
      showToast("已复制文案，发群开卷");
    } else {
      showToast("复制失败，请手动长按复制");
      window.prompt("请手动复制挑战文案", text);
    }
  }

  function showToast(message) {
    clearTimeout(state.toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add("visible");
    state.toastTimer = setTimeout(function () {
      clearToast();
    }, 1600);
  }

  function clearToast() {
    clearTimeout(state.toastTimer);
    ui.toast.classList.remove("visible");
    ui.toast.textContent = "";
  }

  function switchScreen(target) {
    ui.startScreen.classList.toggle("active", target === ui.startScreen);
    ui.gameScreen.classList.toggle("active", target === ui.gameScreen);
    ui.resultScreen.classList.toggle("active", target === ui.resultScreen);
  }

  function triggerShake() {
    ui.gameScreen.classList.remove("shake");
    // Force reflow so repeated shake animation can retrigger.
    void ui.gameScreen.offsetWidth;
    ui.gameScreen.classList.add("shake");
  }

  function loadBestScore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return;
      }
      var parsed = JSON.parse(raw);
      if (typeof parsed.bestScore === "number") {
        state.bestScore = parsed.bestScore;
      }
    } catch (err) {
      state.bestScore = 0;
    }
  }

  function saveBestScore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ bestScore: state.bestScore }));
    } catch (err) {
      // Ignore quota and private mode errors for static games.
    }
  }

  function updateStartBest() {
    ui.startBest.textContent = String(state.bestScore);
  }

  function vibrate(duration) {
    if (navigator.vibrate) {
      navigator.vibrate(duration);
    }
  }

  function random(min, max) {
    return Math.random() * (max - min) + min;
  }

  function randomInt(min, max) {
    return Math.floor(random(min, max + 1));
  }
})();
