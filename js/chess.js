(() => {
    const board = document.querySelector('#chess-board');
    const status = document.querySelector('#chess-status');
    const checkmateOverlay = document.querySelector('#checkmate-overlay');
    const checkmateWinner = document.querySelector('#checkmate-winner');
    const checkmateReplay = document.querySelector('#checkmate-replay');
    const restartChess = document.querySelector('#restart-chess');
    const promotion = document.querySelector('#promotion');
    const promotionPiece = document.querySelector('#promotion-piece');
    const showChess = document.querySelector('#show-chess');
    const showHunt = document.querySelector('#show-hunt');
    const symbols = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
        k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
    const names = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
    const row = square => Math.floor(square / 8);
    const column = square => square % 8;
    const color = piece => piece === piece.toUpperCase() ? 'White' : 'Black';
    const opponent = side => side === 'White' ? 'Black' : 'White';
    let position;
    let selected;
    let destinations;
    let pending;
    let finished;

    function orientSquare(square) {
        return position.turn === 'White' ? square : 63 - square;
    }

    function switchGame(chessVisible) {
        document.querySelector('#chess').hidden = !chessVisible;
        document.querySelector('#number-hunt').hidden = chessVisible;
        showChess.setAttribute('aria-pressed', chessVisible);
        showHunt.setAttribute('aria-pressed', !chessVisible);
    }

    function reaches(squares, from, to, attackOnly = false, enPassant = null) {
        if (from === to) return false;
        const piece = squares[from];
        const type = piece.toLowerCase();
        const dr = row(to) - row(from);
        const dc = column(to) - column(from);
        const vertical = Math.abs(dr);
        const horizontal = Math.abs(dc);
        if (type === 'p') {
            const white = color(piece) === 'White';
            const step = white ? -1 : 1;
            if (horizontal === 1 && dr === step) {
                return attackOnly || Boolean(squares[to]) || to === enPassant;
            }
            if (attackOnly || dc !== 0 || squares[to]) return false;
            return dr === step || (dr === 2 * step && row(from) === (white ? 6 : 1)
                && !squares[from + 8 * step]);
        }
        if (type === 'k') return Math.max(vertical, horizontal) === 1;
        if (type === 'n') return vertical * horizontal === 2;

        const straight = dr === 0 || dc === 0;
        const diagonal = vertical === horizontal;
        if (!(straight && type !== 'b') && !(diagonal && type !== 'r')) return false;
        const step = Math.sign(dr) * 8 + Math.sign(dc);
        for (let square = from + step; square !== to; square += step) {
            if (squares[square]) return false;
        }
        return true;
    }

    function attacked(squares, target, by) {
        return squares.some((piece, from) => piece && color(piece) === by
            && reaches(squares, from, target, true));
    }

    function inCheck(squares, side) {
        return attacked(squares, squares.indexOf(side === 'White' ? 'K' : 'k'), opponent(side));
    }

    function castleRook(state, from, to) {
        const white = state.turn === 'White';
        const home = white ? 60 : 4;
        if (from !== home || Math.abs(to - from) !== 2 || inCheck(state.squares, state.turn)) return null;
        const direction = Math.sign(to - from);
        const rook = home + (direction === 1 ? 3 : -4);
        if (!state.castling.has(rook) || state.squares[rook] !== (white ? 'R' : 'r')) return null;
        for (let square = home + direction; square !== rook; square += direction) {
            if (state.squares[square]) return null;
        }
        const transit = state.squares.slice();
        transit[home + direction] = transit[home];
        transit[home] = '';
        return inCheck(transit, state.turn) ? null : rook;
    }

    function moveSquares(state, from, to, rook, promoteTo) {
        const squares = state.squares.slice();
        const piece = squares[from];
        squares[from] = '';
        if (piece.toLowerCase() === 'p' && to === state.enPassant) {
            squares[row(from) * 8 + column(to)] = '';
        }
        if (rook !== null) {
            squares[(from + to) / 2] = squares[rook];
            squares[rook] = '';
        }
        squares[to] = promoteTo ? (state.turn === 'White' ? promoteTo.toUpperCase() : promoteTo) : piece;
        return squares;
    }

    function legalMoves(state, from) {
        const piece = state.squares[from];
        if (!piece || color(piece) !== state.turn) return [];
        const moves = [];
        for (let to = 0; to < 64; to++) {
            const target = state.squares[to];
            if (target && (color(target) === state.turn || target.toLowerCase() === 'k')) continue;
            const rook = piece.toLowerCase() === 'k' && row(from) === row(to)
                ? castleRook(state, from, to) : null;
            if (rook === null && !reaches(state.squares, from, to, false, state.enPassant)) continue;
            if (!inCheck(moveSquares(state, from, to, rook), state.turn)) moves.push({ to, rook });
        }
        return moves;
    }

    function render() {
        Array.from(board.children).forEach((button, index) => {
            const square = orientSquare(index);
            const piece = position.squares[square];
            const coordinate = 'abcdefgh'[column(square)] + (8 - row(square));
            button.textContent = symbols[piece] || '';
            button.setAttribute('aria-label', coordinate + ', '
                + (piece ? color(piece) + ' ' + names[piece.toLowerCase()] : 'empty'));
            button.setAttribute('aria-pressed', selected === square);
            button.classList.toggle('selected', selected === square);
            button.classList.toggle('destination', destinations.some(move => move.to === square));
        });
        promotion.hidden = !pending;
        if (pending) {
            status.textContent = position.turn + ' must choose a promotion piece.';
            return;
        }
        const checked = inCheck(position.squares, position.turn);
        finished = !position.squares.some((piece, square) => piece && legalMoves(position, square).length);
        if (finished) {
            if (checked) {
                const result = opponent(position.turn) + ' wins!';
                status.textContent = 'Checkmate. ' + result;
                checkmateWinner.textContent = result;
                checkmateOverlay.hidden = false;
                board.inert = true;
                checkmateReplay.focus();
            } else {
                status.textContent = 'Draw by stalemate.';
            }
        } else {
            status.textContent = position.turn + ' to move.' + (checked ? ' Check!' : '');
        }
    }

    function play(move, promoteTo) {
        const piece = position.squares[selected].toLowerCase();
        const castling = position.castling;
        castling.delete(selected);
        castling.delete(move.to);
        if (piece === 'k') {
            castling.delete(position.turn === 'White' ? 56 : 0);
            castling.delete(position.turn === 'White' ? 63 : 7);
        }
        position.squares = moveSquares(position, selected, move.to, move.rook, promoteTo);
        position.enPassant = piece === 'p' && Math.abs(move.to - selected) === 16
            ? (move.to + selected) / 2 : null;
        position.turn = opponent(position.turn);
        selected = null;
        destinations = [];
        pending = null;
        render();
    }

    function selectSquare(square) {
        if (finished || pending) return;
        const move = destinations.find(candidate => candidate.to === square);
        if (move) {
            const piece = position.squares[selected];
            if (piece.toLowerCase() === 'p' && (row(square) === 0 || row(square) === 7)) {
                pending = move;
                promotionPiece.value = 'q';
                render();
                promotionPiece.focus();
            } else {
                play(move);
            }
            return;
        }
        const piece = position.squares[square];
        selected = selected !== square && piece && color(piece) === position.turn ? square : null;
        destinations = selected === null ? [] : legalMoves(position, selected);
        render();
    }

    function startChess() {
        checkmateOverlay.hidden = true;
        board.inert = false;
        position = {
            squares: [...'rnbqkbnrpppppppp', ...Array(32).fill(''), ...'PPPPPPPPRNBQKBNR'],
            turn: 'White',
            castling: new Set([0, 7, 56, 63]),
            enPassant: null
        };
        selected = null;
        destinations = [];
        pending = null;
        render();
    }

    for (let square = 0; square < 64; square++) {
        const button = document.createElement('button');
        button.type = 'button';
        button.classList.toggle('dark', (row(square) + column(square)) % 2 === 1);
        button.addEventListener('click', () => selectSquare(orientSquare(square)));
        board.append(button);
    }
    document.querySelector('#confirm-promotion').addEventListener('click', () => {
        if (pending) {
            const destination = pending.to;
            play(pending, promotionPiece.value);
            if (!finished) board.children[orientSquare(destination)].focus();
        }
    });
    restartChess.addEventListener('click', startChess);
    checkmateReplay.addEventListener('click', () => {
        startChess();
        board.children[56].focus();
    });
    document.querySelector('#checkmate-review').addEventListener('click', () => {
        checkmateOverlay.hidden = true;
        board.inert = false;
        restartChess.focus();
    });
    showChess.addEventListener('click', () => switchGame(true));
    showHunt.addEventListener('click', () => switchGame(false));
    startChess();
})();
