#!/bin/bash
# Evaluates Easy/Hard Mode milestones, visited rooms, student signatures, and
# builds JSON payloads for `STATUS` (fast polling) and `AUDIT` (full export).

# Pre-formatted empty JSON fragments reused when emitting the inactive difficulty's fields.
EMPTY_LOOT_JSON='"loot_1":{"inEntrada":false,"inOrigin":false},"loot_2":{"inEntrada":false,"inOrigin":false},"loot_3":{"inEntrada":false,"inOrigin":false},"loot_4":{"inEntrada":false,"inOrigin":false}'
EMPTY_MURAL_JSON='"inEntrada":false,"inOrigin":false'
EMPTY_HARD_MILESTONES_JSON='"capillaVisible":false,"bovedaVisible":false,"notaVisible":false,"estatuaDestruida":false,"monstruoDerrotado":false,"orbe2Creado":false,"orbe3Creado":false,"pocionCopiada":false,"tamborEliminado":false,"magoOscuro":false,"fosoFin":false,"armaduraCreada":false,"portalCamara":false,"portalGrieta":false,"firmaBiblioteca":false,"firmaLaboratorio":false,"firmaFoso":false,"haraposRecogidos":false,"pinguinoAlimentado":false,"vidrioBendecido":false,"robotEnsamblado":false,"robotDerrotado":false,"robotMataAlumno":false'
EMPTY_EASY_MILESTONES_JSON='"trampaEliminada":false,"refugioCreado":false,"salaVaciaEliminada":false,"cofreAbierto":false,"cuadroCopiado":false,"llaveMovida":false,"secretoVisible":false,"claveCreada":false,"firmaCreada":false,"guardianCompletado":false'

# Base64-encodes a UTF-8 string on a single line for safe JSON transport.
b64_str() {
    printf '%s' "$1" | /bin/base64 -w 0
}

# Base64-encodes a regular file's contents on a single line (empty if missing).
b64_file() {
    if [ -f "$1" ]; then
        /bin/base64 -w 0 "$1" 2>/dev/null || true
    fi
}

# Runs a test command and assigns JSON boolean `"true"` or `"false"` to variable `$1`.
bool_var() {
    local _target="$1"
    shift
    if "$@"; then
        printf -v "$_target" 'true'
    else
        printf -v "$_target" 'false'
    fi
}

# Appends `,"key":true|false` to an accumulating JSON object string variable.
append_bool_kv() {
    local _target="$1"
    local _key="$2"
    local _sep="$3"
    shift 3
    local _val="false"
    if "$@"; then
        _val="true"
    fi
    printf -v "$_target" '%s%s"%s":%s' "${!_target}" "$_sep" "$_key" "$_val"
}

# Returns 0 if comma-separated inventory string `$1` contains exact item `$2` (ignoring spaces).
inv_has() {
    local inv_clean="${1// /}"
    local needle="$2"
    case ",$inv_clean," in
        *,"$needle",*) return 0 ;;
        *) return 1 ;;
    esac
}

# Returns 0 if any candidate directory contains a file matching case-insensitive pattern `$1`.
has_sig_in_dir() {
    local sig_pat="$1"
    shift
    local dir
    for dir in "$@"; do
        if [ -d "$dir" ]; then
            local found=""
            IFS= read -r -d '' found < <(/usr/bin/find "$dir" -maxdepth 1 -type f -iname "$sig_pat" -print0 2>/dev/null) || true
            if [ -n "$found" ]; then
                return 0
            fi
        fi
    done
    return 1
}

# Checks whether the Easy Mode password file exists in an expected room and contains `dragon`.
check_easy_clave() {
    local sec_name="$1"
    local clave_name="$2"
    local candidate
    for candidate in "$ENTRADA/$sec_name/$clave_name" "$ENTRADA/.$sec_name/$clave_name" "$ENTRADA/$clave_name"; do
        if [ -f "$candidate" ] && /bin/grep -qi 'dragon' "$candidate" 2>/dev/null; then
            return 0
        fi
    done
    return 1
}

# Serializes `.bashcrawl_visited` into a JSON array of base64-encoded relative room paths.
build_visited_b64_json() {
    local _out_var="$1"
    local _vis_buf="["
    local first_vis=1
    if [ -r "$VISITED_FILE" ]; then
        local vline="" b64_line=""
        while IFS= read -r vline || [ -n "$vline" ]; do
            [ -z "$vline" ] && continue
            [ "$vline" = "." ] && vline=""
            b64_line=$(b64_str "$vline")
            [ "$first_vis" -eq 1 ] || _vis_buf+=","
            _vis_buf+="\"$b64_line\""
            first_vis=0
        done < "$VISITED_FILE"
    fi
    if [ "$first_vis" -eq 1 ]; then
        _vis_buf+='""'
    fi
    _vis_buf+="]"
    printf -v "$_out_var" '%s' "$_vis_buf"
}

# Evaluates the 10 Easy Mode milestones and collects signature files (`fast` vs `full` detail).
build_easy_progress_section() {
    local detail_mode="$1"
    local ez_trampa ez_refugio ez_pasillo ez_sala_vacia
    local ez_cofre_out ez_galeria ez_cuadro ez_llave
    local ez_secreto ez_clave ez_firma_name ez_victoria ez_sig_pat
    load_easy_locale_names

    local sigs_json="[]"
    local has_easy_sig=0
    if [ "$detail_mode" = "fast" ]; then
        while IFS= read -r -d '' _found_sig; do
            has_easy_sig=1
            break
        done < <(/usr/bin/find "$ENTRADA" -type f \( -name "$ez_firma_name" -o -iname "$ez_sig_pat" \) -size +0c -print0 2>/dev/null)
        [ "$has_easy_sig" -eq 1 ] && sigs_json='[{"pathBase64":"MQ==","contentBase64":""}]'
    else
        sigs_json="["
        local first_sig=1
        local sig_path=""
        while IFS= read -r -d '' sig_path; do
            local rel_sig="${sig_path#"$ENTRADA"/}"
            [ "$first_sig" -eq 1 ] || sigs_json+=","
            sigs_json+="{\"pathBase64\":\"$(b64_str "$rel_sig")\",\"contentBase64\":\"$(b64_file "$sig_path")\"}"
            first_sig=0
            has_easy_sig=1
        done < <(/usr/bin/find "$ENTRADA" -type f \( -name "$ez_firma_name" -o -iname "$ez_sig_pat" \) -size +0c -print0 2>/dev/null)
        sigs_json+="]"
    fi

    local easy_json="{"
    append_bool_kv easy_json "trampaEliminada" "" test ! -e "$ENTRADA/$ez_trampa"
    append_bool_kv easy_json "refugioCreado" "," test -d "$ENTRADA/$ez_refugio"
    append_bool_kv easy_json "salaVaciaEliminada" "," test ! -e "$ENTRADA/$ez_pasillo/$ez_sala_vacia"
    append_bool_kv easy_json "cofreAbierto" "," test -f "$ENTRADA/$ez_pasillo/$ez_cofre_out"
    append_bool_kv easy_json "cuadroCopiado" "," test -f "$ENTRADA/$ez_cuadro" -a -f "$ENTRADA/$ez_galeria/$ez_cuadro"
    append_bool_kv easy_json "llaveMovida" "," test -f "$ENTRADA/$ez_llave" -a ! -e "$ENTRADA/$ez_galeria/$ez_llave"
    append_bool_kv easy_json "secretoVisible" "," test -d "$ENTRADA/$ez_secreto"
    append_bool_kv easy_json "claveCreada" "," check_easy_clave "$ez_secreto" "$ez_clave"
    append_bool_kv easy_json "firmaCreada" "," test "$has_easy_sig" -eq 1
    append_bool_kv easy_json "guardianCompletado" "," test -f "$ENTRADA/$ez_secreto/$ez_victoria" -o -f "$ENTRADA/.$ez_secreto/$ez_victoria"
    easy_json+="}"

    PROGRESS_SECTION="\"loot\":{$EMPTY_LOOT_JSON},\"mural\":{$EMPTY_MURAL_JSON},\"bombsRemainingBase64\":[],\"signatures\":$sigs_json,\"milestones\":{$EMPTY_HARD_MILESTONES_JSON},\"easyMilestones\":$easy_json"
}

# Evaluates the 25 Hard Mode milestones (loot, mural, bombs, signatures, inventory, portals, robot).
build_hard_progress_section() {
    local detail_mode="$1"
    local inv_raw="$2"
    local d_sot d_arm d_cam d_cap d_pat d_avi d_sal d_bib
    local d_bov d_for d_viv d_lab d_gri d_are d_fos d_agu d_ent d_asc d_sat
    local f_l1 f_l2 f_l3 f_l4 f_mural f_bomba f_nota f_pedazos f_despojos
    local f_orbe2 f_orbe3 f_pocion f_tambor f_mago f_fin
    local f_armadura f_robot_win f_robot_dead f_pinguino_fed
    local i_harapos i_pescado i_cristal i_armadura sig_pat
    load_hard_locale_names

    local l1_e l1_o l2_e l2_o l3_e l3_o l4_e l4_o
    bool_var l1_e test -f "$ENTRADA/$f_l1"
    bool_var l1_o test -f "$ENTRADA/$d_sot/$d_arm/$f_l1"
    bool_var l2_e test -f "$ENTRADA/$f_l2"
    bool_var l2_o test -f "$ENTRADA/.$d_cap/$d_pat/$d_avi/$f_l2" -o -f "$ENTRADA/$d_cap/$d_pat/$d_avi/$f_l2"
    bool_var l3_e test -f "$ENTRADA/$f_l3"
    bool_var l3_o test -f "$ENTRADA/.$d_bov/$d_for/$f_l3" -o -f "$ENTRADA/$d_bov/$d_for/$f_l3"
    bool_var l4_e test -f "$ENTRADA/$f_l4"
    bool_var l4_o test -f "$ENTRADA/$d_gri/$d_agu/$f_l4"
    local loot_json="{\"loot_1\":{\"inEntrada\":$l1_e,\"inOrigin\":$l1_o},\"loot_2\":{\"inEntrada\":$l2_e,\"inOrigin\":$l2_o},\"loot_3\":{\"inEntrada\":$l3_e,\"inOrigin\":$l3_o},\"loot_4\":{\"inEntrada\":$l4_e,\"inOrigin\":$l4_o}}"

    local mu_e mu_o
    bool_var mu_e test -f "$ENTRADA/$f_mural"
    bool_var mu_o test -f "$ENTRADA/$d_sot/$d_arm/$d_cam/$f_mural"
    local mural_json="{\"inEntrada\":$mu_e,\"inOrigin\":$mu_o}"

    local bombs_json="[]"
    local sigs_json="[]"
    if [ "$detail_mode" = "fast" ]; then
        local has_bomb=0 has_sig=0 found_path=""
        while IFS= read -r -d '' found_path; do
            case "${found_path##*/}" in
                "$f_bomba") has_bomb=1 ;;
                *) has_sig=1 ;;
            esac
            [ "$has_bomb" -eq 1 ] && [ "$has_sig" -eq 1 ] && break
        done < <(/usr/bin/find "$ENTRADA" -type f \( -name "$f_bomba" -o -iname "$sig_pat" \) -print0 2>/dev/null)
        [ "$has_bomb" -eq 1 ] && bombs_json='["MQ=="]'
        [ "$has_sig" -eq 1 ] && sigs_json='[{"pathBase64":"MQ==","contentBase64":""}]'
    else
        bombs_json="["
        local first_bomb=1 bomb_path=""
        while IFS= read -r -d '' bomb_path; do
            local rel_bomb="${bomb_path#"$ENTRADA"/}"
            [ "$first_bomb" -eq 1 ] || bombs_json+=","
            bombs_json+="\"$(b64_str "$rel_bomb")\""
            first_bomb=0
        done < <(/usr/bin/find "$ENTRADA" -type f -name "$f_bomba" -print0 2>/dev/null)
        bombs_json+="]"

        sigs_json="["
        local first_sig=1 sig_path=""
        while IFS= read -r -d '' sig_path; do
            local rel_sig="${sig_path#"$ENTRADA"/}"
            [ "$first_sig" -eq 1 ] || sigs_json+=","
            sigs_json+="{\"pathBase64\":\"$(b64_str "$rel_sig")\",\"contentBase64\":\"$(b64_file "$sig_path")\"}"
            first_sig=0
        done < <(/usr/bin/find "$ENTRADA" -type f -iname "$sig_pat" -print0 2>/dev/null)
        sigs_json+="]"
    fi

    local m_armadura="false"
    if [ -e "$ENTRADA/$d_gri/$f_armadura" ] && inv_has "$inv_raw" "$i_armadura"; then
        m_armadura="true"
    fi

    local pinguino_fed="false" m_harapos="false" m_pinguino="false"
    bool_var pinguino_fed test -f "$ENTRADA/.$d_cap/$d_pat/$d_avi/$f_pinguino_fed" -o -f "$ENTRADA/$d_cap/$d_pat/$d_avi/$f_pinguino_fed"
    if inv_has "$inv_raw" "$i_harapos"; then
        if inv_has "$inv_raw" "$i_pescado" || [ "$pinguino_fed" = "true" ]; then
            m_harapos="true"
        fi
    fi
    if [ "$pinguino_fed" = "true" ] && ! inv_has "$inv_raw" "$i_pescado"; then
        m_pinguino="true"
    fi

    local vidrio_bless="false" m_vidrio="false"
    bool_var vidrio_bless test -f "$ENTRADA/.$d_bov/.bless" -o -f "$ENTRADA/$d_bov/.bless"
    if [ "$vidrio_bless" = "true" ] && ! inv_has "$inv_raw" "$i_cristal"; then
        m_vidrio="true"
    fi

    local hard_json="{"
    append_bool_kv hard_json "capillaVisible" "" test -d "$ENTRADA/$d_cap"
    append_bool_kv hard_json "bovedaVisible" "," test -d "$ENTRADA/$d_bov"
    append_bool_kv hard_json "notaVisible" "," test -f "$ENTRADA/$f_nota"
    append_bool_kv hard_json "estatuaDestruida" "," test -f "$ENTRADA/$d_sot/$d_arm/$d_cam/$f_pedazos"
    append_bool_kv hard_json "monstruoDerrotado" "," test -f "$ENTRADA/.$d_cap/$d_pat/$d_avi/$d_sal/$f_despojos" -o -f "$ENTRADA/$d_cap/$d_pat/$d_avi/$d_sal/$f_despojos"
    append_bool_kv hard_json "orbe2Creado" "," test -e "$ENTRADA/.$d_bov/$d_for/$f_orbe2" -o -e "$ENTRADA/$d_bov/$d_for/$f_orbe2"
    append_bool_kv hard_json "orbe3Creado" "," test -e "$ENTRADA/.$d_bov/$d_for/$f_orbe3" -o -e "$ENTRADA/$d_bov/$d_for/$f_orbe3"
    append_bool_kv hard_json "pocionCopiada" "," test -f "$ENTRADA/.$d_bov/$d_for/$d_viv/$f_pocion" -o -f "$ENTRADA/$d_bov/$d_for/$d_viv/$f_pocion"
    append_bool_kv hard_json "tamborEliminado" "," test ! -e "$ENTRADA/$d_gri/$d_are/$d_fos/$f_tambor"
    append_bool_kv hard_json "magoOscuro" "," test -e "$ENTRADA/$d_gri/$d_are/$d_fos/$f_mago"
    append_bool_kv hard_json "fosoFin" "," test -e "$ENTRADA/$d_gri/$d_are/$d_fos/$f_fin"
    hard_json+=",\"armaduraCreada\":$m_armadura"
    append_bool_kv hard_json "portalCamara" "," test -L "$ENTRADA/$d_sot/$d_arm/$d_cam/portal" -a -d "$ENTRADA/$d_sot/$d_arm/$d_cam/portal/$d_bib"
    append_bool_kv hard_json "portalGrieta" "," test -L "$ENTRADA/.$d_cap/$d_pat/$d_avi/$d_sal/portal" -a -d "$ENTRADA/.$d_cap/$d_pat/$d_avi/$d_sal/portal/$d_agu" -o -L "$ENTRADA/$d_cap/$d_pat/$d_avi/$d_sal/portal" -a -d "$ENTRADA/$d_cap/$d_pat/$d_avi/$d_sal/portal/$d_agu"
    append_bool_kv hard_json "firmaBiblioteca" "," has_sig_in_dir "$sig_pat" "$ENTRADA/$d_cap/$d_pat/$d_avi/$d_sal/$d_bib" "$ENTRADA/.$d_cap/$d_pat/$d_avi/$d_sal/$d_bib"
    append_bool_kv hard_json "firmaLaboratorio" "," has_sig_in_dir "$sig_pat" "$ENTRADA/$d_bov/$d_for/$d_viv/$d_lab" "$ENTRADA/.$d_bov/$d_for/$d_viv/$d_lab"
    append_bool_kv hard_json "firmaFoso" "," has_sig_in_dir "$sig_pat" "$ENTRADA/$d_gri/$d_are/$d_fos"
    hard_json+=",\"haraposRecogidos\":$m_harapos,\"pinguinoAlimentado\":$m_pinguino,\"vidrioBendecido\":$m_vidrio"
    append_bool_kv hard_json "robotEnsamblado" "," test -x "$ENTRADA/$d_gri/$d_agu/$d_ent/$d_asc/$d_sat/robot"
    append_bool_kv hard_json "robotDerrotado" "," test -f "$ENTRADA/$d_gri/$d_agu/$d_ent/$d_asc/$d_sat/$f_robot_win"
    append_bool_kv hard_json "robotMataAlumno" "," test -f "$ENTRADA/$d_gri/$d_agu/$d_ent/$d_asc/$d_sat/$f_robot_dead"
    hard_json+="}"

    PROGRESS_SECTION="\"loot\":$loot_json,\"mural\":$mural_json,\"bombsRemainingBase64\":$bombs_json,\"signatures\":$sigs_json,\"milestones\":$hard_json,\"easyMilestones\":{$EMPTY_EASY_MILESTONES_JSON}"
}

# Assembles the core JSON fields (`PROGRESS_JSON`) shared by both `STATUS` and `AUDIT`.
build_progress_json() {
    local detail_mode="${1:-full}"
    local inv_raw=""
    if [ -r "$INV_FILE" ]; then
        IFS= read -r inv_raw < "$INV_FILE" || true
    fi

    local cur_pwd_raw="" cur_room_rel=""
    if [ -r "$PWD_FILE" ]; then
        IFS= read -r cur_pwd_raw < "$PWD_FILE" || true
    fi
    if [ "$cur_pwd_raw" = "$ENTRADA" ]; then
        cur_room_rel=""
    elif [[ "$cur_pwd_raw" == "$ENTRADA/"* ]]; then
        cur_room_rel="${cur_pwd_raw#"$ENTRADA"/}"
    fi

    local cur_room_b64 visited_b64_json
    cur_room_b64=$(b64_str "$cur_room_rel")
    build_visited_b64_json visited_b64_json

    local PROGRESS_SECTION=""
    if [ "$ACTIVE_DIFFICULTY" = "easy" ]; then
        build_easy_progress_section "$detail_mode"
    else
        build_hard_progress_section "$detail_mode" "$inv_raw"
    fi

    PROGRESS_JSON="\"difficulty\":\"$ACTIVE_DIFFICULTY\",\"lang\":\"$ACTIVE_LANG\",\"currentRoomBase64\":\"$cur_room_b64\",\"visitedRoomsBase64\":$visited_b64_json,$PROGRESS_SECTION"
}

# Emits a lightweight framed `STATUS` snapshot over `ttyS1` (FD 3) for live sidebar/map polling.
handle_status() {
    build_progress_json fast
    printf '<<<BASHCRAWL_STATUS_START>>>\n' >&3
    printf '{%s}\n' "$PROGRESS_JSON" >&3
    printf '<<<BASHCRAWL_STATUS_END>>>\n' >&3
}

# Emits a full framed `AUDIT` report including directory tree, history, session env, and `.tar.gz` checkpoint.
handle_audit() {
    build_progress_json full

    local tree_b64 hist_b64 env_b64 tar_b64
    tree_b64=$(/usr/bin/tree -n -a -F --charset=ascii "$ENTRADA" 2>/dev/null | /bin/base64 -w 0 || true)
    hist_b64=$(b64_file "$HISTORY_FILE")
    env_b64=$(b64_file "$SESSION_ENV")

    local tar_targets=("$GAME_DIR_NAME/$ENTRADA_NAME")
    [ -f "$HISTORY_FILE" ] && tar_targets+=(".bash_history")
    [ -f "$SESSION_ENV" ] && tar_targets+=(".bashcrawl_session.env")
    [ -f "$INV_FILE" ] && tar_targets+=(".bashcrawl_inv")
    [ -f "$PWD_FILE" ] && tar_targets+=(".bashcrawl_pwd")
    [ -f "$VISITED_FILE" ] && tar_targets+=(".bashcrawl_visited")
    tar_b64=$(/bin/tar -cf - -C "$HOME_DIR" "${tar_targets[@]}" 2>/dev/null | /bin/gzip -1 | /bin/base64 -w 0 || true)

    printf '<<<BASHCRAWL_AUDIT_START>>>\n' >&3
    printf '{%s,"treeBase64":"%s","historyBase64":"%s","sessionEnvBase64":"%s","checkpointTarGzBase64":"%s"}\n' \
        "$PROGRESS_JSON" "$tree_b64" "$hist_b64" "$env_b64" "$tar_b64" >&3
    printf '<<<BASHCRAWL_AUDIT_END>>>\n' >&3
}
