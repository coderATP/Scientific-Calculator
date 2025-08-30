// script.js - robust tokenizer + shunting-yard evaluator
// Replace your current script.js with this file.

window.addEventListener("DOMContentLoaded", () => {
  // ---------- Elements ----------
  const display = document.getElementById("display");
  const historyDisplay = document.getElementById("history");
  if (!display || !historyDisplay) {
    console.error("Missing #display or #history in DOM.");
    return;
  }

  // Buttons (safe-get)
  const btn = id => document.getElementById(id);
  const equalsBtn = btn("equals");
  const clearBtn  = btn("clear");
  const delBtn    = btn("del");
  const ansBtn    = btn("ans");
  const factBtn   = btn("fact");
  const powBtn    = btn("pow");
  const tenpowBtn = btn("tenpow");
  const invBtn    = btn("inv");
  const percentBtn= btn("percent");
  const secondBtn = btn("second");
  const hypBtn    = btn("hyp");
  const degRadBtn = btn("deg-rad");
  const randBtn   = btn("rand");
  const absBtn    = btn("abs");
  const squareBtn = btn("square");
  const mcBtn     = btn("mc");
  const mrBtn     = btn("mr");
  const mplusBtn  = btn("mplus");
  const mminusBtn = btn("mminus");
  const histUpBtn = btn("history-up");
  const histDnBtn = btn("history-down");

  // find function buttons by data-value or text
  function findByDataOrText(dataVal, text) {
    return document.querySelector(`button[data-value="${dataVal}"]`)
      || Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim().toLowerCase() === text.toLowerCase());
  }
  const sinBtn = findByDataOrText("sin(", "sin");
  const cosBtn = findByDataOrText("cos(", "cos");
  const tanBtn = findByDataOrText("tan(", "tan");
  const logBtn = findByDataOrText("log(", "log");
  const lnBtn  = findByDataOrText("ln(", "ln");
  const sqrtBtn = document.querySelector('button[data-value="√("]') 
                 || Array.from(document.querySelectorAll("button")).find(b => ["√","∛"].includes(b.textContent.trim()));
  const nPrBtn = findByDataOrText("nPr","nPr");
  const nCrBtn = findByDataOrText("nCr","nCr");

  // ---------- State ----------
  let lastAnswer = 0;
  let memory = 0;
  let history = [];
  let historyIndex = -1;
  let secondMode = false;
  let hypMode = false;

  // ---------- Math helpers ----------
  function factorial(n) {
    n = Number(n);
    if (!Number.isFinite(n) || n < 0) return NaN;
    if (Math.floor(n) !== n) return NaN; // only integer factorial
    if (n <= 1) return 1;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  function combination(n, r) { n = Number(n); r = Number(r); if (r<0||n<0||r>n) return NaN; return factorial(n)/(factorial(r)*factorial(n-r)); }
  function permutation(n, r) { n = Number(n); r = Number(r); if (r<0||n<0||r>n) return NaN; return factorial(n)/factorial(n-r); }

  // ---------- Tokenizer ----------
  // Token types: number, const, func (function name), op (operator), paren
  function tokenize(input) {
    const src = String(input);
    const tokens = [];
    let i = 0;
    const len = src.length;

    const numberRE = /^[0-9]+(?:\.[0-9]*)?(?:[eE][+\-]?[0-9]+)?/;

    while (i < len) {
      const ch = src[i];

      if (/\s/.test(ch)) { i++; continue; }

      // number (including scientific)
      const rem = src.slice(i);
      const m = rem.match(numberRE);
      if (m) {
        tokens.push({type:'number', value: Number(m[0])});
        i += m[0].length;
        continue;
      }

      // symbols/constants: π, e
      if (ch === 'π' || ch === 'π'.charAt(0)) {
        tokens.push({type:'const', value:'PI'});
        i++; continue;
      }
      if (ch === 'e') {
        // if 'e' is separate (not part of number, numbers with e already taken), treat as constant
        tokens.push({type:'const', value:'E'});
        i++; continue;
      }

      // multi-char operators: '**'
      if (src.slice(i, i+2) === '**') { tokens.push({type:'op', value:'**'}); i+=2; continue; }

      // single-char operators and parentheses and postfix chars
      if (ch === '+' || ch === '-' || ch === '×' || ch === '÷' || ch === '*' || ch === '/' ||
          ch === '(' || ch === ')' || ch === '!' || ch === '^' || ch === '%' || ch === 'P' || ch === 'C') {
        // normalize × -> * and ÷ -> /
        if (ch === '×') tokens.push({type:'op', value:'*'});
        else if (ch === '÷') tokens.push({type:'op', value:'/'});
        else if (ch === '^') tokens.push({type:'op', value:'**'});
        else if (ch === '(' || ch === ')') tokens.push({type:'paren', value:ch});
        else tokens.push({type:'op', value:ch});
        i++; continue;
      }

      // dot or unknown single char like '.' handled above in numberRE; handle '.' alone as number?
      if (ch === '.') { // lone dot, attempt to parse as 0.x number
        const rem2 = src.slice(i);
        const m2 = rem2.match(/^\.[0-9]+(?:[eE][+\-]?[0-9]+)?/);
        if (m2) {
          tokens.push({type:'number', value: Number(m2[0])});
          i += m2[0].length;
          continue;
        }
      }

      // identifiers: letters like sin, asin, log, rand, pi (we will accept 'pi' too)
      if (/[A-Za-zαβγδ]/.test(ch) || ch === 'π') {
        let j = i;
        while (j < len && /[A-Za-z0-9_π]/.test(src[j])) j++;
        let ident = src.slice(i,j);

        // support lowercase normalization for function detection
        const identLower = ident.toLowerCase();

        // if next non-space char is '(' -> function token
        let k = j;
        while (k < len && /\s/.test(src[k])) k++;
        if (k < len && src[k] === '(') {
          tokens.push({type:'func', value: identLower});
        } else {
          // treat known words as constants: 'pi'
          if (identLower === 'pi') tokens.push({type:'const', value:'PI'});
          else if (identLower === 'e') tokens.push({type:'const', value:'E'});
          else {
            // Unknown bare identifier - we'll treat as constant if it's 'rand' with no (), else as function name (so users can write rand())
            // but to keep things strict, treat it as func (user should provide parentheses)
            tokens.push({type:'ident', value: identLower});
          }
        }
        i = j;
        continue;
      }

      // if we reach here, char is unrecognized - push it as single char (so user can debug)
      tokens.push({type:'unknown', value: ch});
      i++;
    } // end while

    return tokens;
  }

  // ---------- Insert implicit multiplication ----------
  function insertImplicitMultiplication(tokens) {
    if (!tokens || tokens.length < 2) return tokens;
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      out.push(t);
      if (i === tokens.length-1) break;
      const a = t;
      const b = tokens[i+1];

      // Types that can be left of implicit multiplication:
      // number, const, ident (like variable), ')'  , '!' postfix , '%' postfix
      const leftOk = (
        a.type === 'number' ||
        a.type === 'const' ||
        a.type === 'ident' ||
        (a.type === 'paren' && a.value === ')') ||
        (a.type === 'op' && (a.value === '!')) ||
        (a.type === 'op' && (a.value === '%'))
      );

      // Types that can be right of implicit multiplication:
      // number, const, func (function call), '(', ident
      const rightOk = (
        b.type === 'number' ||
        b.type === 'const' ||
        b.type === 'func' ||
        (b.type === 'paren' && b.value === '(') ||
        b.type === 'ident'
      );

      if (leftOk && rightOk) {
        // insert multiplication operator token
        out.push({type:'op', value:'*'});
      }
    }
    return out;
  }

  // ---------- Shunting-yard to RPN ----------
  const OPERATORS = {
    '+': {prec:2, assoc:'left', arity:2},
    '-': {prec:2, assoc:'left', arity:2},
    '*': {prec:3, assoc:'left', arity:2},
    '/': {prec:3, assoc:'left', arity:2},
    '**': {prec:4, assoc:'right', arity:2},
    'u-': {prec:5, assoc:'right', arity:1}, // unary minus
    '!': {prec:6, assoc:'left', arity:1, postfix:true},
    '%': {prec:6, assoc:'left', arity:1, postfix:true},
    'P': {prec:3, assoc:'left', arity:2},
    'C': {prec:3, assoc:'left', arity:2}
  };

  function toRPN(tokens) {
    const output = [];
    const ops = []; // stack of operators / functions / parens

    function opInfo(v) { return OPERATORS[v] || null; }

    for (let i=0;i<tokens.length;i++) {
      const t = tokens[i];

      if (t.type === 'number' || t.type === 'const') {
        output.push(t);
        continue;
      }

      if (t.type === 'ident') {
        // treat bare identifiers (like pi spelled without parentheses) as constants if possible
        if (t.value === 'pi') output.push({type:'const', value:'PI'});
        else if (t.value === 'e') output.push({type:'const', value:'E'});
        else output.push({type:'ident', value:t.value});
        continue;
      }

      if (t.type === 'func') {
        ops.push(t); // function token
        continue;
      }

      if (t.type === 'op') {
        const val = t.value;

        // detect unary minus: if '-' and previous token is start or operator or '('
        if (val === '-' ) {
          const prev = tokens[i-1];
          const prevIsValue = prev && (prev.type === 'number' || prev.type === 'const' || prev.type === 'paren' && prev.value === ')' || prev.type === 'ident');
          if (!prevIsValue) {
            // unary minus
            const u = 'u-';
            // handle like operator
            while (ops.length) {
              const top = ops[ops.length-1];
              if (top.type === 'op') {
                const topInfo = opInfo(top.value);
                const curInfo = opInfo(u);
                if (!topInfo) break;
                if ((topInfo.prec > curInfo.prec) || (topInfo.prec === curInfo.prec && curInfo.assoc === 'left')) {
                  output.push(ops.pop());
                } else break;
              } else break;
            }
            ops.push({type:'op', value:u});
            continue;
          }
        }

        // postfix operators (like ! and %) - push directly to output as operator token
        const info = opInfo(val);
        if (info && info.postfix) {
          output.push(t);
          continue;
        }

        // normal binary operator
        while (ops.length) {
          const top = ops[ops.length-1];
          if (top.type === 'op') {
            const topInfo = opInfo(top.value);
            if (!topInfo) break;
            const curInfo = opInfo(val);
            if (!curInfo) break;
            if ((topInfo.prec > curInfo.prec) || (topInfo.prec === curInfo.prec && curInfo.assoc === 'left')) {
              output.push(ops.pop());
            } else break;
          } else if (top.type === 'func') {
            // functions have higher precedence — move them down?
            output.push(ops.pop());
          } else break;
        }
        ops.push(t);
        continue;
      }

      if (t.type === 'paren') {
        if (t.value === '(') {
          ops.push(t);
        } else {
          // ')': pop until '('
          let foundLeft = false;
          while (ops.length) {
            const top = ops.pop();
            if (top.type === 'paren' && top.value === '(') { foundLeft = true; break; }
            output.push(top);
          }
          // if function is on top, pop it to output
          if (ops.length && ops[ops.length-1].type === 'func') {
            output.push(ops.pop());
          }
          if (!foundLeft) {
            // mismatched paren - ignore (balanceParens should have handled)
          }
        }
        continue;
      }

      // unknown tokens
      output.push(t);
    } // next token

    while (ops.length) {
      const top = ops.pop();
      if (top.type === 'paren') {
        // mismatched paren, ignore
        continue;
      }
      output.push(top);
    }

    return output;
  }

  // ---------- RPN evaluator ----------
  function evalRPN(rpn) {
    const trig = (function() {
      const degMode = (degRadBtn && degRadBtn.textContent === "DEG");
      return {
        sin:  x => degMode ? Math.sin(x * Math.PI / 180) : Math.sin(x),
        cos:  x => degMode ? Math.cos(x * Math.PI / 180) : Math.cos(x),
        tan:  x => degMode ? Math.tan(x * Math.PI / 180) : Math.tan(x),
        asin: x => degMode ? (Math.asin(x) * 180 / Math.PI) : Math.asin(x),
        acos: x => degMode ? (Math.acos(x) * 180 / Math.PI) : Math.acos(x),
        atan: x => degMode ? (Math.atan(x) * 180 / Math.PI) : Math.atan(x),
        sinh: Math.sinh,
        cosh: Math.cosh,
        tanh: Math.tanh,
        asinh: Math.asinh,
        acosh: Math.acosh,
        atanh: Math.atanh
      };
    })();

    const stack = [];
    for (let i=0;i<rpn.length;i++) {
      const t = rpn[i];
      if (t.type === 'number') { stack.push(t.value); continue; }
      if (t.type === 'const') {
        if (t.value === 'PI') stack.push(Math.PI);
        else if (t.value === 'E') stack.push(Math.E);
        else stack.push(NaN);
        continue;
      }
      if (t.type === 'ident') {
        // treat bare identifier as NaN or if 'ans' maybe implement? For now NaN
        if (t.value === 'ans') stack.push(lastAnswer);
        else stack.push(NaN);
        continue;
      }
      if (t.type === 'func') {
        const fname = t.value.toLowerCase();
        // zero-arg function e.g. rand()
        if (fname === 'rand') {
          stack.push(Math.random());
          continue;
        }
        // single-arg functions: sin,cos, tan, asin, etc; handle others
        const a = stack.pop();
        if (a === undefined) { stack.push(NaN); continue; }
        // map function
        if (['sin','cos','tan','asin','acos','atan','sinh','cosh','tanh','asinh','acosh','atanh'].includes(fname)) {
          stack.push(trig[fname](a));
        } else if (fname === 'sqrt') stack.push(Math.sqrt(a));
        else if (fname === 'cbrt') stack.push(Math.cbrt(a));
        else if (fname === 'abs') stack.push(Math.abs(a));
        else if (fname === 'log') stack.push(Math.log10(a));
        else if (fname === 'ln') stack.push(Math.log(a));
        else if (fname === 'exp') stack.push(Math.exp(a));
        else {
          // unknown function
          stack.push(NaN);
        }
        continue;
      }
      if (t.type === 'op') {
        const v = t.value;
        // postfix unary
        if (v === '!') {
          const a = stack.pop();
          stack.push(factorial(a));
          continue;
        }
        if (v === '%') {
          const a = stack.pop();
          stack.push(a/100);
          continue;
        }
        // unary minus handled as 'u-'
        if (v === 'u-') {
          const a = stack.pop();
          stack.push(-a);
          continue;
        }
        // binary operators
        const b = stack.pop();
        const a = stack.pop();
        if (a === undefined || b === undefined) { stack.push(NaN); continue; }
        if (v === '+') stack.push(a + b);
        else if (v === '-') stack.push(a - b);
        else if (v === '*' ) stack.push(a * b);
        else if (v === '/') stack.push(a / b);
        else if (v === '**') stack.push(Math.pow(a, b));
        else if (v === 'P') stack.push(permutation(a, b));
        else if (v === 'C') stack.push(combination(a, b));
        else stack.push(NaN);
        continue;
      }
      // fallback
      stack.push(NaN);
    } // loop

    return stack.length ? stack[stack.length-1] : NaN;
  }

  // ---------- Helper pipeline ----------
  function balanceParens(expr) {
    if (!expr) return expr;
    let open = (expr.match(/\(/g) || []).length;
    let close = (expr.match(/\)/g) || []).length;
    if (open > close) expr = expr + ')'.repeat(open - close);
    if (close > open) {
      let excess = close - open;
      while (excess > 0 && expr.endsWith(')')) { expr = expr.slice(0, -1); excess--; }
    }
    return expr;
  }

  // ---------- Main evaluate (exposed) ----------
  function evaluate() {
    try {
      let exprRaw = String(display.value || "");

      // 1) balance parens
      let expr = balanceParens(exprRaw);

      // 2) tokenize
      let tokens = tokenize(expr);

      // 3) insert implicit multiplication
      tokens = insertImplicitMultiplication(tokens);

      // 4) convert tokens to RPN
      const rpn = toRPN(tokens);

      // 5) evaluate RPN
      const value = evalRPN(rpn);

      // show
      if (typeof value === 'number' && !Number.isFinite(value)) {
        display.value = "Error";
      } else {
        display.value = String(value);
        lastAnswer = value;
        history.push(`${expr} = ${value}`);
        historyIndex = history.length - 1;
      }
      historyDisplay.value = expr;
    } catch (err) {
      console.error("Evaluation failed:", err);
      display.value = "Error";
    }
  }

  // expose evaluate for tests
  window.evaluate = evaluate;

  // ---------- Wiring UI buttons ----------
  // generic data-value buttons
  document.querySelectorAll("button[data-value]").forEach(b => {
    const v = b.getAttribute("data-value");
    // We will handle some special ones explicitly—skip them here
    const skip = new Set(['sin(','cos(','tan(','log(','ln(','√(','nPr','nCr']);
    if (skip.has(v)) return;
    b.addEventListener("click", () => display.value += v);
  });

  // trig button insertion uses current modes
  function trigToken(base) {
    // base: 'sin' | 'cos' | 'tan'
    if (hypMode && secondMode) return 'a' + base + 'h'; // asinh
    if (hypMode) return base + 'h';                     // sinh
    if (secondMode) {
      if (base === 'sin') return 'asin';
      if (base === 'cos') return 'acos';
      if (base === 'tan') return 'atan';
    }
    return base;
  }
  if (sinBtn) sinBtn.addEventListener("click", () => display.value += trigToken('sin') + '(');
  if (cosBtn) cosBtn.addEventListener("click", () => display.value += trigToken('cos') + '(');
  if (tanBtn) tanBtn.addEventListener("click", () => display.value += trigToken('tan') + '(');

  if (logBtn) logBtn.addEventListener("click", () => display.value += 'log(');
  if (lnBtn)  lnBtn.addEventListener("click", () => display.value += 'ln(');

  // --- Square root / cube root button ---
  if (sqrtBtn) {
    sqrtBtn.addEventListener("click", () => {
      if (secondMode) {
        display.value += 'cbrt(';
      } else {
        display.value += 'sqrt(';
      }
    });
  }


  if (factBtn) factBtn.addEventListener("click", () => display.value += '!');
  if (nPrBtn) nPrBtn.addEventListener("click", () => display.value += 'P');
  if (nCrBtn) nCrBtn.addEventListener("click", () => display.value += 'C');

  if (powBtn) powBtn.addEventListener("click", () => display.value += '**');
  if (tenpowBtn) tenpowBtn.addEventListener("click", () => display.value += '10**');
  if (invBtn) invBtn.addEventListener("click", () => display.value = display.value ? `1/(${display.value})` : '1/(');
  if (percentBtn) percentBtn.addEventListener("click", () => display.value += '%');
  if (randBtn) randBtn.addEventListener("click", () => display.value += 'rand()');
  if (absBtn) absBtn.addEventListener("click", () => display.value += 'abs(');

  if (equalsBtn) equalsBtn.addEventListener("click", evaluate);
  if (clearBtn) clearBtn.addEventListener("click", () => { display.value = ''; historyDisplay.value = ''; });
  if (delBtn) delBtn.addEventListener("click", () => { display.value = display.value.slice(0, -1); });
  if (ansBtn) ansBtn.addEventListener("click", () => display.value += String(lastAnswer));

  // memory
  if (mcBtn) mcBtn.addEventListener("click", () => memory = 0);
  if (mrBtn) mrBtn.addEventListener("click", () => display.value += String(memory));
  if (mplusBtn) mplusBtn.addEventListener("click", () => { const v = Number(display.value); if (!Number.isNaN(v)) memory += v; });
  if (mminusBtn) mminusBtn.addEventListener("click", () => { const v = Number(display.value); if (!Number.isNaN(v)) memory -= v; });

  // history nav
  if (histUpBtn) histUpBtn.addEventListener("click", () => {
    if (historyIndex > 0) { historyIndex--; display.value = String(history[historyIndex]).replace(/^.*=\s*/,''); }
  });
  if (histDnBtn) histDnBtn.addEventListener("click", () => {
    if (historyIndex < history.length - 1) { historyIndex++; display.value = String(history[historyIndex]).replace(/^.*=\s*/,''); }
  });

  // mode toggles
  function updateModeUI() {
    if (secondBtn) secondBtn.classList.toggle('active', secondMode);
    if (hypBtn) hypBtn.classList.toggle('active', hypMode);
    if (degRadBtn) degRadBtn.textContent = (degRadBtn.textContent === "DEG" ? "DEG" : "RAD"); // keep as is
    if (squareBtn) squareBtn.textContent = secondMode ? 'x³' : 'x²';
    if (sqrtBtn)  sqrtBtn.textContent  = secondMode ? '∛' : '√';
  }
  
  if (secondBtn) {
    secondBtn.addEventListener("click", () => {
      secondMode = !secondMode;
  
      // Toggle labels for trig buttons
      if (sinBtn) sinBtn.textContent = secondMode ? "sin⁻¹" : "sin";
      if (cosBtn) cosBtn.textContent = secondMode ? "cos⁻¹" : "cos";
      if (tanBtn) tanBtn.textContent = secondMode ? "tan⁻¹" : "tan";
  
      // Toggle sqrt button label
      if (sqrtBtn) sqrtBtn.textContent = secondMode ? "∛" : "√";
  
      // Toggle active class for visual feedback
      secondBtn.classList.toggle("active", secondMode);
    });
  }
  
  if (hypBtn) {
    hypBtn.addEventListener("click", () => {
      hypMode = !hypMode;
  
      // Toggle active class for visual feedback
      hypBtn.classList.toggle("active", hypMode);
    });
  } 
  if (degRadBtn) {
    degRadBtn.addEventListener("click", () => {
      if (degRadBtn.textContent === "DEG") {
        degRadBtn.textContent = "RAD";
        degRadBtn.classList.remove("DEG");
        degRadBtn.classList.add("RAD");
      } else {
        degRadBtn.textContent = "DEG";
        degRadBtn.classList.remove("RAD");
        degRadBtn.classList.add("DEG");
      }
      updateModeUI();
    });
  } 

  updateModeUI();

  // expose internals for debugging
  window._calc = { tokenize, insertImplicitMultiplication, toRPN, evalRPN, evaluate, factorial, permutation, combination };
  
  // ---------- History placeholder logic ----------
  function showHistoryPlaceholder() {
    if (!historyDisplay.value) {
      historyDisplay.value = "coderATP";
      historyDisplay.classList.add("placeholder");
    }
  }
  
  function clearHistoryPlaceholder() {
    if (historyDisplay.classList.contains("placeholder")) {
      historyDisplay.value = "";
      historyDisplay.classList.remove("placeholder");
    }
  }
  
  // Initialize placeholder on load
  showHistoryPlaceholder();
  
  // Clear placeholder when any calculator button is pressed
  document.querySelectorAll(".calculator button").forEach(btn => {
    btn.addEventListener("click", clearHistoryPlaceholder);
  });
  
  // Re-show placeholder if history gets cleared
  clearBtn.addEventListener("click", () => {
    display.value = "";
    historyDisplay.value = "";
    showHistoryPlaceholder();
  });
});