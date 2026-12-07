#!/bin/bash
# Localización de nombres de salas, ficheros y rutas del jugador para bashcrawl-audit-daemon.

apply_lang_names() {
    case "$ACTIVE_LANG" in
        en)
            GAME_DIR_NAME="dungeons and terminals"
            ENTRADA_NAME="entrance"
            ;;
        fr)
            GAME_DIR_NAME="donjons et terminaux"
            ENTRADA_NAME="entree"
            ;;
        *)
            ACTIVE_LANG="es"
            GAME_DIR_NAME="terminales y mazmorras"
            ENTRADA_NAME="entrada"
            ;;
    esac
    printf '%s\n' "$ACTIVE_LANG" > /run/bashcrawl_lang 2>/dev/null || true
}

update_user_paths() {
    apply_lang_names
    HOME_DIR="/home/$ACTIVE_USER"
    GAME_DIR="$HOME_DIR/$GAME_DIR_NAME"
    ENTRADA="$GAME_DIR/$ENTRADA_NAME"
    HISTORY_FILE="$HOME_DIR/.bash_history"
    SESSION_ENV="$HOME_DIR/.bashcrawl_session.env"
    RESUME_ENV="$HOME_DIR/.bashcrawl_resume.env"
    INV_FILE="$HOME_DIR/.bashcrawl_inv"
    PWD_FILE="$HOME_DIR/.bashcrawl_pwd"
    VISITED_FILE="$HOME_DIR/.bashcrawl_visited"
}

clean_all_game_dirs() {
    /bin/rm -rf \
        "$HOME_DIR/terminales y mazmorras" \
        "$HOME_DIR/dungeons and terminals" \
        "$HOME_DIR/terminals and dungeons" \
        "$HOME_DIR/donjons et terminaux" \
        "$HOME_DIR/terminaux et donjons"
}

# Detecta el directorio entrada/entrance/entree dentro de unpack/, actualiza ACTIVE_LANG y rutas,
# y escribe la ruta encontrada en la variable indicada por $1.
detect_unpacked_entrada() {
    local _out_var="$1"
    local unpack_root="$2"
    local found=""

    if [ -d "$unpack_root/dungeons and terminals/entrance" ]; then
        ACTIVE_LANG="en"
        found="$unpack_root/dungeons and terminals/entrance"
    elif [ -d "$unpack_root/terminals and dungeons/entrance" ]; then
        ACTIVE_LANG="en"
        found="$unpack_root/terminals and dungeons/entrance"
    elif [ -d "$unpack_root/donjons et terminaux/entree" ]; then
        ACTIVE_LANG="fr"
        found="$unpack_root/donjons et terminaux/entree"
    elif [ -d "$unpack_root/terminaux et donjons/entree" ]; then
        ACTIVE_LANG="fr"
        found="$unpack_root/terminaux et donjons/entree"
    elif [ -d "$unpack_root/terminales y mazmorras/entrada" ]; then
        ACTIVE_LANG="es"
        found="$unpack_root/terminales y mazmorras/entrada"
    elif [ -d "$unpack_root/bashcrawl/entrada" ]; then
        ACTIVE_LANG="es"
        found="$unpack_root/bashcrawl/entrada"
    else
        return 1
    fi

    update_user_paths
    printf -v "$_out_var" '%s' "$found"
    return 0
}

load_easy_locale_names() {
    ez_trampa="trampa.txt"; ez_refugio="refugio"; ez_pasillo="pasillo"; ez_sala_vacia="sala_vacia"
    ez_cofre_out="tesoro_cofre.txt"; ez_galeria="galeria"; ez_cuadro="cuadro.txt"; ez_llave="llave.txt"
    ez_secreto="secreto"; ez_clave="clave.txt"; ez_firma_name="firma.txt"; ez_victoria="victoria.txt"; ez_sig_pat="*estuvo*aqu*"
    case "$ACTIVE_LANG" in
        en)
            ez_trampa="trap.txt"; ez_refugio="shelter"; ez_pasillo="corridor"; ez_sala_vacia="empty_room"
            ez_cofre_out="chest_treasure.txt"; ez_galeria="gallery"; ez_cuadro="painting.txt"; ez_llave="key.txt"
            ez_secreto="secret"; ez_clave="password.txt"; ez_firma_name="signature.txt"; ez_victoria="victory.txt"; ez_sig_pat="*was*here*"
            ;;
        fr)
            ez_trampa="piege.txt"; ez_refugio="refuge"; ez_pasillo="couloir"; ez_sala_vacia="salle_vide"
            ez_cofre_out="tresor_coffre.txt"; ez_galeria="galerie"; ez_cuadro="tableau.txt"; ez_llave="cle.txt"
            ez_secreto="secret"; ez_clave="mot_de_passe.txt"; ez_firma_name="signature.txt"; ez_victoria="victoire.txt"; ez_sig_pat="*tait*ici*"
            ;;
    esac
}

load_hard_locale_names() {
    d_sot="sotano"; d_arm="armeria"; d_cam="camara"
    d_cap="capilla"; d_pat="patio"; d_avi="aviario"; d_sal="salon"; d_bib="biblioteca"
    d_bov="boveda"; d_for="fortaleza"; d_viv="vivero"; d_lab="laboratorio"
    d_gri=".grieta"; d_are="arena"; d_fos="foso"; d_agu="aguja"; d_ent="entresuelo"; d_asc=".ascensor"; d_sat=".satelite"
    f_l1="loot_1.txt"; f_l2="loot_2.txt"; f_l3="loot_3.txt"; f_l4="loot_4.txt"
    f_mural="mensaje_pared.txt"; f_bomba="bomba.txt"; f_nota="nota"; f_pedazos="pedazos"; f_despojos="despojos"
    f_orbe2="orbe2"; f_orbe3="orbe3"; f_pocion="pocion"; f_tambor="tambor"; f_mago="mago-oscuro"; f_fin="fin"
    f_armadura="armadura"; f_robot_win="hechizo"; f_robot_dead="cadaver"; f_pinguino_fed=".pinguino_alimentado"
    i_harapos="harapos"; i_pescado="pescado"; i_cristal="cristal"; i_armadura="armadura"
    sig_pat="*estuvo*aqu*"

    case "$ACTIVE_LANG" in
        en)
            d_sot="cellar"; d_arm="armoury"; d_cam="chamber"
            d_cap="chapel"; d_pat="courtyard"; d_avi="aviary"; d_sal="hall"; d_bib="library"
            d_bov="vault"; d_for="stronghold"; d_viv="nursery"; d_lab="lab"
            d_gri=".rift"; d_are="arena"; d_fos="pit"; d_agu="spire"; d_ent="mezzanine"; d_asc=".lift"; d_sat=".satellite"
            f_mural="wall_message.txt"; f_bomba="bomb.txt"; f_nota="note"; f_pedazos="pieces"; f_despojos="carcass"
            f_orbe2="orb2"; f_orbe3="orb3"; f_pocion="potion"; f_tambor="drum"; f_mago="dark-mage"; f_fin="end"
            f_armadura="armour"; f_robot_win="spell"; f_robot_dead="corpse"; f_pinguino_fed=".penguin_fed"
            i_harapos="rags"; i_pescado="fish"; i_cristal="crystal"; i_armadura="armour"
            sig_pat="*was*here*"
            ;;
        fr)
            d_sot="cave"; d_arm="armurerie"; d_cam="chambre"
            d_cap="chapelle"; d_pat="cour"; d_avi="voliere"; d_sal="salon"; d_bib="bibliotheque"
            d_bov="voute"; d_for="forteresse"; d_viv="serre"; d_lab="laboratoire"
            d_gri=".faille"; d_are="arene"; d_fos="fosse"; d_agu="fleche"; d_ent="mezzanine"; d_asc=".ascenseur"; d_sat=".satellite"
            f_l1="butin_1.txt"; f_l2="butin_2.txt"; f_l3="butin_3.txt"; f_l4="butin_4.txt"
            f_mural="message_mur.txt"; f_bomba="bombe.txt"; f_nota="note"; f_pedazos="morceaux"; f_despojos="depouilles"
            f_orbe2="orbe2"; f_orbe3="orbe3"; f_pocion="potion"; f_tambor="tambour"; f_mago="mage-noir"; f_fin="fin"
            f_armadura="armure"; f_robot_win="sort"; f_robot_dead="cadavre"; f_pinguino_fed=".pingouin_nourri"
            i_harapos="haillons"; i_pescado="poisson"; i_cristal="cristal"; i_armadura="armure"
            sig_pat="*tait*ici*"
            ;;
    esac
}
