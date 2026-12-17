/* Super Adventure: original canvas platform game.
   Uses jQuery for interface events; gameplay is drawn and updated on HTML5 Canvas. */
$(function () {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const $home = $('#homeScreen'), $pause = $('#pauseScreen'), $end = $('#endScreen');
  const keys = { left: false, right: false };
  let state = 'home', score = 0, coins = 0, lives = 3, level = 1;
  let camera = 0, lastTime = 0, soundOn = true, audioCtx = null;
  let player, platforms, coinItems, enemies, powerups, particles, flag, worldWidth;
  const gravity = 1550;

  function sound(freq, duration = .09, type = 'sine', volume = .045) {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = type; osc.frequency.value = freq; gain.gain.value = volume;
      gain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + duration);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + duration);
    } catch (_) {}
  }
  function updateHud() {
    $('#score').text(String(score).padStart(6, '0'));
    $('#coins').text(coins); $('#lives').text(lives); $('#level').text(level);
  }
  function rect(x,y,w,h,color) { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); }
  function makeLevel(n) {
    worldWidth = 2600 + n * 650;
    platforms = [{x:0,y:470,w:worldWidth,h:70,ground:true}];
    const gapEvery = Math.max(520, 720 - n*45);
    for (let x=300; x<worldWidth-220; x+=gapEvery) {
      platforms.push({x:x+100,y:365-(x%3)*12,w:130,h:20});
      platforms.push({x:x+320,y:300+(x%2)*28,w:110,h:20});
      if (n > 1) platforms.push({x:x+500,y:390,w:100,h:18});
    }
    // A few raised brick ledges and solid pipe obstacles.
    for (let x=520; x<worldWidth-300; x+=850) {
      platforms.push({x:x,y:425,w:74,h:45,pipe:true});
      platforms.push({x:x+180,y:385,w:125,h:18});
    }
    coinItems = [];
    for (let x=170; x<worldWidth-150; x+=125) {
      const y = (Math.floor(x/125)%3===0) ? 320 : 415;
      coinItems.push({x,y,w:18,h:22,got:false,bob:Math.random()*6});
    }
    enemies = [];
    for (let x=600; x<worldWidth-300; x+=620-n*25) {
      enemies.push({x,y:442,w:34,h:28,vx:(Math.random()>.5?1:-1)*(65+n*18),alive:true,min:x-90,max:x+150});
    }
    powerups = [{x:900,y:420,w:26,h:28,used:false}];
    if (n > 1) powerups.push({x:worldWidth*.62,y:330,w:26,h:28,used:false});
    particles = [];
    player = {x:60,y:390,w:30,h:42,vx:0,vy:0,onGround:false,face:1,invuln:0,big:false,walk:0};
    flag = {x:worldWidth-135,y:235};
    camera = 0; updateHud();
  }
  function resetGame() { score=0; coins=0; lives=3; level=1; makeLevel(level); updateHud(); }
  function startGame() { resetGame(); state='playing'; $home.addClass('hidden'); $pause.addClass('hidden'); $end.addClass('hidden'); sound(660,.12); }
  function pauseGame() { if(state!=='playing') return; state='paused'; $pause.removeClass('hidden'); }
  function resumeGame() { if(state!=='paused') return; state='playing'; $pause.addClass('hidden'); lastTime=performance.now(); }
  function finishLevel() {
    state='leveldone'; $end.removeClass('hidden'); $('#endEyebrow').text(level===3?'ALL WORLDS CLEARED':'LEVEL COMPLETE');
    $('#endTitle').text(level===3?'CHAMPION!':'GREAT JOB!');
    $('#endMessage').text(level===3?'You finished every adventure! Final score: '+score:'You reached the flag. Get ready for the next challenge!');
    $('#nextBtn').toggle(level<3).text('NEXT LEVEL →'); sound(880,.25);
  }
  function nextLevel() {
    if(level>=3) { startGame(); return; }
    level++; makeLevel(level); state='playing'; $end.addClass('hidden'); sound(740,.12);
  }
  function loseLife() {
    if(player.invuln>0 || state!=='playing') return;
    lives--; updateHud(); sound(130,.3,'sawtooth');
    if(lives<=0) {
      state='gameover'; $end.removeClass('hidden'); $('#endEyebrow').text('GAME OVER');
      $('#endTitle').text('TRY AGAIN!'); $('#endMessage').text('Final score: '+score+' — every hero gets another chance.');
      $('#nextBtn').hide();
    } else {
      player.x=Math.max(50,camera+60); player.y=350; player.vx=0; player.vy=0; player.invuln=1.8;
    }
  }
  function overlap(a,b) { return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y; }
  function addParticles(x,y,color,count=8) {
    for(let i=0;i<count;i++) particles.push({x,y,vx:(Math.random()-.5)*210,vy:-Math.random()*190,life:.55,color});
  }
  function update(dt) {
    if(state!=='playing') return;
    const accel=1850, maxSpeed=270;
    if(keys.left) { player.vx-=accel*dt; player.face=-1; }
    if(keys.right) { player.vx+=accel*dt; player.face=1; }
    if(!keys.left&&!keys.right) player.vx*=Math.pow(.0008,dt);
    player.vx=Math.max(-maxSpeed,Math.min(maxSpeed,player.vx));
    player.vy+=gravity*dt;
    const oldY=player.y;
    player.x+=player.vx*dt;
    player.x=Math.max(0,Math.min(worldWidth-player.w,player.x));
    player.y+=player.vy*dt;
    player.onGround=false;
    // Landing collision: resolve only while falling, so side walls do not snag the player.
    if(player.vy>=0) {
      for(const p of platforms) {
        if(player.x+player.w>p.x && player.x<p.x+p.w &&
           oldY+player.h<=p.y+8 && player.y+player.h>=p.y) {
          player.y=p.y-player.h; player.vy=0; player.onGround=true;
        }
      }
    }
    if(player.y>H+120) loseLife();
    if(player.invuln>0) player.invuln-=dt;
    if(Math.abs(player.vx)>20 && player.onGround) player.walk+=dt*13;

    for(const c of coinItems) {
      c.bob+=dt*4;
      if(!c.got && overlap(player,{x:c.x,y:c.y+Math.sin(c.bob)*4,w:c.w,h:c.h})) {
        c.got=true; coins++; score+=100; updateHud(); sound(990,.08,'sine');
        addParticles(c.x,c.y,'#ffe45e',5);
      }
    }
    for(const e of enemies) {
      if(!e.alive) continue;
      e.x+=e.vx*dt;
      if(e.x<e.min || e.x+e.w>e.max) e.vx*=-1;
      if(overlap(player,e)) {
        if(player.vy>80 && oldY+player.h<=e.y+12) {
          e.alive=false; player.vy=-440; score+=200; updateHud(); sound(240,.1,'square'); addParticles(e.x,e.y,'#9b5638',9);
        } else loseLife();
      }
    }
    for(const p of powerups) {
      if(!p.used && overlap(player,p)) {
        p.used=true; player.big=true; score+=500; updateHud(); sound(520,.2); addParticles(p.x,p.y,'#ff9c42',12);
      }
    }
    if(player.x+player.w>flag.x && player.y+player.h>flag.y-10) finishLevel();
    for(const part of particles) { part.x+=part.vx*dt; part.y+=part.vy*dt; part.vy+=450*dt; part.life-=dt; }
    particles=particles.filter(p=>p.life>0);
    camera=Math.max(0,Math.min(worldWidth-W,player.x-W*.38));
  }

  function drawBackground() {
    const sky=ctx.createLinearGradient(0,0,0,H); sky.addColorStop(0,'#62c9f3'); sky.addColorStop(1,'#c2f3ff');
    rect(0,0,W,H,sky);
    // distant soft clouds
    for(let i=0;i<8;i++) {
      const x=((i*190-camera*.18)%(W+220)+W+220)%(W+220)-80, y=65+(i%3)*55;
      ctx.fillStyle='rgba(255,255,255,.8)'; ctx.beginPath();
      ctx.arc(x,y,23,0,Math.PI*2); ctx.arc(x+25,y-10,30,0,Math.PI*2); ctx.arc(x+54,y,22,0,Math.PI*2); ctx.fill();
    }
    // mountains
    for(let i=0;i<7;i++) {
      const x=((i*230-camera*.32)%(W+300)+W+300)%(W+300)-130;
      ctx.fillStyle=i%2?'#79c99b':'#63b78c'; ctx.beginPath(); ctx.moveTo(x,470); ctx.lineTo(x+105,235+(i%3)*35); ctx.lineTo(x+220,470); ctx.fill();
      ctx.fillStyle='#e9fff0'; ctx.beginPath(); ctx.moveTo(x+75,302+(i%3)*35); ctx.lineTo(x+105,235+(i%3)*35); ctx.lineTo(x+137,304+(i%3)*35); ctx.fill();
    }
    // little trees
    for(let i=0;i<12;i++) {
      const x=((i*145-camera*.62)%(W+180)+W+180)%(W+180)-60;
      rect(x+17,420,13,50,'#98603a'); ctx.fillStyle='#238a5a'; ctx.beginPath(); ctx.arc(x+23,407,29,0,Math.PI*2); ctx.fill();
    }
  }
  function drawWorld() {
    drawBackground();
    ctx.save(); ctx.translate(-camera,0);
    // platforms and ground
    for(const p of platforms) {
      if(p.ground) {
        rect(p.x,p.y,p.w,p.h,'#45b84c'); rect(p.x,p.y,p.w,12,'#8be05c');
        rect(p.x,p.y+18,p.w,p.h-18,'#a96b37');
        for(let x=p.x+8;x<p.x+p.w;x+=44) { rect(x,p.y+28,3,3,'#7a482b'); }
      } else if(p.pipe) {
        rect(p.x,p.y,p.w,p.h,'#168d47'); rect(p.x-7,p.y,p.w+14,13,'#24bd5d');
        rect(p.x+12,p.y+14,8,p.h-14,'#65e68b');
      } else {
        rect(p.x,p.y,p.w,p.h,'#b96a2e'); rect(p.x,p.y,p.w,5,'#f5b65d');
        for(let x=p.x+38;x<p.x+p.w;x+=40) rect(x,p.y,3,p.h,'#85451f');
        rect(p.x,p.y+9,p.w,2,'#85451f');
      }
    }
    // coins
    for(const c of coinItems) if(!c.got) {
      const cy=c.y+Math.sin(c.bob)*4;
      ctx.fillStyle='#ffbd25'; ctx.beginPath(); ctx.ellipse(c.x+9,cy+11,7,11,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#fff18b'; ctx.lineWidth=2; ctx.stroke();
      rect(c.x+8,cy+5,2,11,'#fff5b0');
    }
    // power mushrooms
    for(const p of powerups) if(!p.used) {
      ctx.fillStyle='#fff0d2'; ctx.fillRect(p.x+4,p.y+12,18,16);
      ctx.fillStyle='#ef4c46'; ctx.beginPath(); ctx.arc(p.x+13,p.y+13,14,Math.PI,0); ctx.fill();
      ctx.fillStyle='white'; ctx.beginPath(); ctx.arc(p.x+8,p.y+7,3,0,Math.PI*2); ctx.arc(p.x+18,p.y+9,3,0,Math.PI*2); ctx.fill();
      rect(p.x+8,p.y+19,4,5,'#6c452c'); rect(p.x+16,p.y+19,4,5,'#6c452c');
    }
    // enemies
    for(const e of enemies) if(e.alive) {
      ctx.fillStyle='#9b5638'; ctx.beginPath(); ctx.roundRect(e.x,e.y,e.w,e.h,9); ctx.fill();
      ctx.fillStyle='white'; ctx.fillRect(e.x+7,e.y+7,7,8); ctx.fillRect(e.x+21,e.y+7,7,8);
      ctx.fillStyle='#25233b'; ctx.fillRect(e.x+10,e.y+10,3,4); ctx.fillRect(e.x+24,e.y+10,3,4);
      rect(e.x+5,e.y+24,10,4,'#513321'); rect(e.x+20,e.y+24,10,4,'#513321');
    }
    // finish flag
    rect(flag.x+10,flag.y,7,235,'#f4f7f9'); ctx.fillStyle='#ff4d50'; ctx.beginPath();
    ctx.moveTo(flag.x+17,flag.y+5); ctx.lineTo(flag.x+75,flag.y+24); ctx.lineTo(flag.x+17,flag.y+45); ctx.fill();
    ctx.fillStyle='#f8cf4e'; ctx.beginPath(); ctx.arc(flag.x+13,flag.y-3,9,0,Math.PI*2); ctx.fill();
    // player character
    if(!(player.invuln>0 && Math.floor(player.invuln*12)%2===0)) drawPlayer();
    for(const p of particles) { ctx.globalAlpha=Math.max(0,p.life*2); rect(p.x,p.y,5,5,p.color); ctx.globalAlpha=1; }
    ctx.restore();
  }
  function drawPlayer() {
    const p=player, h=p.big?56:42, y=p.y-(h-42), x=p.x;
    const running=Math.abs(p.vx)>25 && p.onGround, leg=Math.sin(p.walk)*5;
    // shadow
    ctx.fillStyle='rgba(25,55,50,.2)'; ctx.beginPath(); ctx.ellipse(x+15, p.y+43,15,4,0,0,Math.PI*2); ctx.fill();
    // shoes and legs
    rect(x+3,y+34+Math.max(0,leg),11,8,'#593321'); rect(x+17,y+34+Math.max(0,-leg),11,8,'#593321');
    // overalls/body
    rect(x+5,y+19,21,18,'#2364c8'); rect(x+3,y+15,25,13,'#e8473e');
    rect(x+8,y+24,5,10,'#f5c64f'); rect(x+19,y+24,5,10,'#f5c64f');
    // face and ear
    rect(x+7,y+5,19,16,'#ffc28d'); rect(x+23,y+11,6,7,'#ffc28d');
    // hair, cap, moustache
    rect(x+5,y+3,22,7,'#713b23'); rect(x+3,y+1,25,7,'#e83d37'); rect(x+1,y+6,29,4,'#bd2c2d');
    rect(x+17,y+12,3,4,'#29233a'); rect(x+22,y+16,8,4,'#713b23');
    // arm
    rect(x+(p.face>0?24:0),y+19,7,11,'#ffc28d');
  }
  function render() {
    drawWorld();
    if(state==='home') {
      // subtle attract-mode prompt
      ctx.fillStyle='rgba(18,43,77,.65)'; ctx.font='bold 18px Nunito'; ctx.textAlign='center';
      ctx.fillText('A bright new world is waiting…',W/2, H-28);
    }
  }
  function loop(timestamp) {
    const dt=Math.min((timestamp-lastTime)/1000||0, .033); lastTime=timestamp;
    update(dt); render(); requestAnimationFrame(loop);
  }
  function jump() {
    if(state==='playing' && player.onGround) { player.vy=-590; player.onGround=false; sound(430,.1,'triangle'); }
  }
  $(document).on('keydown',function(e) {
    if(['ArrowLeft','ArrowRight','ArrowUp','Space'].includes(e.code)) e.preventDefault();
    if(e.code==='ArrowLeft'||e.code==='KeyA') keys.left=true;
    if(e.code==='ArrowRight'||e.code==='KeyD') keys.right=true;
    if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW') { if(!e.repeat) jump(); }
    if(e.code==='KeyP'||e.code==='Escape') { if(state==='playing') pauseGame(); else if(state==='paused') resumeGame(); }
  }).on('keyup',function(e) {
    if(e.code==='ArrowLeft'||e.code==='KeyA') keys.left=false;
    if(e.code==='ArrowRight'||e.code==='KeyD') keys.right=false;
  });
  function bindHold(selector, key) {
    $(selector).on('pointerdown',function(e){e.preventDefault();keys[key]=true;})
      .on('pointerup pointercancel pointerleave',function(){keys[key]=false;});
  }
  bindHold('#leftBtn','left'); bindHold('#rightBtn','right');
  $('#jumpBtn').on('pointerdown',function(e){e.preventDefault();jump();});
  $('#startBtn').on('click',startGame);
  $('#pauseBtn').on('click',pauseGame);
  $('#resumeBtn').on('click',resumeGame);
  $('#pauseRestartBtn,#endRestartBtn').on('click',startGame);
  $('#nextBtn').on('click',nextLevel);
  $('#soundBtn').on('click',function(){soundOn=!soundOn;$(this).text(soundOn?'🔊':'🔇');if(soundOn)sound(600,.08);});
  $(window).on('blur',function(){keys.left=keys.right=false;if(state==='playing')pauseGame();});
  makeLevel(1); render(); requestAnimationFrame(loop);
});