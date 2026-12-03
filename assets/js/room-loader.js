(() => {
  const root = document.documentElement;
  const loader = document.querySelector("[data-loader]");
  const boot = loader.querySelector("[data-room-boot]");
  const scene = loader.querySelector(".room-loader__scene");
  const portfolio = loader.querySelector(".room-loader__skip");
  const title = loader.querySelector("#room-loader-title");
  const status = loader.querySelector("[data-loader-status]");
  const percent = loader.querySelector("[data-loader-percent]");
  const meter = loader.querySelector("[data-loader-meter]");
  const bar = loader.querySelector("[data-loader-bar]");
  const retry = loader.querySelector("[data-loader-retry]");
  const enter = document.querySelector("[data-enter]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const bootControls = new AbortController();
  let stopBoot;
  let bootDeadline;
  let bootActive = root.classList.contains("room-booting");
  let progress = 0;

  const showRecovery = (state, message) => {
    loader.dataset.state = state;
    status.textContent = message;
    retry.hidden = false;
  };

  // 3D 模块可能连下载或初始化都未完成，计时器由独立的入口脚本启动。
  const watchdog = setTimeout(() => {
    showRecovery("slow", "加载时间较长，可以重试或直接查看作品集。");
  }, 10_000);

  const revealRoom = () => {
    if (bootActive || progress !== 100 || loader.classList.contains("is-opening")) return;
    const moveFocus = loader.contains(document.activeElement);
    const finishOpening = () => {
      loader.classList.add("is-hidden");
      enter.disabled = false;
      if (moveFocus) enter.focus({ preventScroll: true });
    };
    loader.inert = true;
    window.dispatchEvent(new Event("room:reveal"));
    loader.classList.add("is-opening");
    if (reducedMotion.matches) {
      finishOpening();
    } else {
      // 淡入完成后再恢复界面控件与键盘焦点。
      const opening = loader.getAnimations();
      Promise.allSettled(opening.map((animation) => animation.finished)).then(finishOpening);
    }
  };

  const finishBoot = (completed = false) => {
    if (!bootActive) return;
    const moveFocus = boot.contains(document.activeElement);
    bootActive = false;
    clearTimeout(bootDeadline);
    stopBoot?.();
    bootControls.abort();
    root.classList.remove("room-booting");
    if (completed) {
      loader.classList.add("has-booted");
    } else {
      scene.style.removeProperty("--boot-push");
    }
    if (moveFocus) portfolio.focus({ preventScroll: true });
    revealRoom();
  };

  const onProgress = ({ detail }) => {
    if (detail.progress < progress) return;
    progress = detail.progress;
    bar.value = progress;
    meter.style.setProperty("--room-load-progress", `${progress}%`);
    percent.textContent = `${progress}%`;
    if (loader.dataset.state !== "slow" || progress === 100) {
      if (status.textContent !== detail.message) status.textContent = detail.message;
    }
    if (progress !== 100) return;

    clearTimeout(watchdog);
    window.removeEventListener("room:loading", onProgress);
    revealRoom();
  };
  window.addEventListener("room:loading", onProgress);

  if (bootActive) {
    try { sessionStorage.setItem("room-boot-seen", "1"); } catch {}
    const options = { signal: bootControls.signal };
    boot.querySelector("[data-skip-boot]").addEventListener("click", () => finishBoot(), options);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") finishBoot();
    }, options);
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches) finishBoot();
    }, options);
    // 开场模块独立兜底，3D 已经加载完成时也不能卡在全屏遮罩。
    bootDeadline = setTimeout(() => finishBoot(), 9_000);
    import("./room-boot.js").then(({ startRoomBoot }) => {
      if (!bootActive) return;
      stopBoot = startRoomBoot(boot, scene, () => finishBoot(true));
      if (stopBoot) boot.classList.add("is-playing");
      else finishBoot();
    }).catch(() => finishBoot());
  }

  retry.addEventListener("click", () => window.location.reload());

  import("./room.js").catch((error) => {
    clearTimeout(watchdog);
    window.removeEventListener("room:loading", onProgress);
    title.textContent = "小屋暂时无法打开";
    showRecovery("error", "可以重新加载，或直接查看作品集。");
    console.warn("3D 小屋初始化失败", error);
  });
})();
